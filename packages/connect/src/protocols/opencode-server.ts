import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { MorseError } from "@morse/core/errors";
import type {
  HistoryItem,
  ToolCall,
  ToolSchema,
  TurnOutput,
  Usage,
} from "@morse/core";
import type { DiscoveredModel } from "../domain";
import {
  failure,
  isRecord,
  linkSignal,
  numberOr,
  parseSse,
  stringOf,
  toolCallFrom,
} from "./transport";
import type {
  ProviderAdapter,
  ProviderDefinition,
  RoutedTurnRequest,
} from "./types";

type OpenCodeServerConfig = {
  readonly baseUrl: string;
  readonly password: string;
};

type SseEvent = {
  readonly event: string;
  readonly data: string;
};

type LocalModel = {
  readonly externalId: string;
  readonly displayName: string;
  readonly contextWindow: number;
  readonly reasoningLevels: readonly string[];
};

function localProvider(provider: ProviderDefinition): ProviderDefinition {
  return { ...provider, baseUrl: "" };
}

function authHeaders(config: OpenCodeServerConfig): HeadersInit {
  return {
    authorization: `Basic ${Buffer.from(`opencode:${config.password}`).toString("base64")}`,
  };
}
function urlOf(baseUrl: string, path: string): string {
  return `${baseUrl}${path.startsWith("/") ? path : `/${path}`}`;
}

function serverBaseUrl(provider: ProviderDefinition): string {
  const override = provider.baseUrl.trim();
  if (override !== "") return override.replace(/\/$/, "");

  const configured = process.env["OPENCODE_SERVER_URL"]?.trim();
  if (configured !== undefined && configured !== "") {
    return configured.replace(/\/$/, "");
  }

  let output: string;
  try {
    output = execFileSync("opencode", ["service", "status"], {
      encoding: "utf8",
      timeout: 5000,
      stdio: ["ignore", "pipe", "ignore"],
    });
  } catch {
    throw new MorseError(
      "network",
      "OpenCode server is not running. Start it with `opencode service start`.",
    );
  }
  const [url] = output.match(/https?:\/\/[^\s]+/) ?? [];
  if (url === undefined) {
    throw new MorseError("network", "OpenCode server did not report a URL");
  }
  return url.replace(/\/$/, "");
}

function serviceConfigPath(): string {
  const configuredDir = process.env["OPENCODE_CONFIG_DIR"]?.trim();
  if (configuredDir !== undefined && configuredDir !== "") {
    return join(configuredDir, "service.json");
  }
  const configHome = process.env["XDG_CONFIG_HOME"]?.trim();
  if (configHome !== undefined && configHome !== "") {
    return join(configHome, "opencode", "service.json");
  }
  return join(homedir(), ".config", "opencode", "service.json");
}

function servicePassword(provider: ProviderDefinition, secret: string): string {
  const supplied = secret.trim();
  if (supplied !== "" && supplied !== provider.defaultSecret) return supplied;

  const configured = process.env["OPENCODE_SERVICE_PASSWORD"]?.trim();
  if (configured !== undefined && configured !== "") return configured;

  try {
    const parsed: unknown = JSON.parse(
      readFileSync(serviceConfigPath(), "utf8"),
    );
    if (!isRecord(parsed)) throw new Error("service file is not an object");
    const password = stringOf(parsed, "password");
    if (password === undefined || password === "") {
      throw new Error("service file has no password");
    }
    return password;
  } catch {
    throw new MorseError(
      "auth",
      "OpenCode service password is unavailable. Start OpenCode or set OPENCODE_SERVICE_PASSWORD.",
    );
  }
}

async function serverFailure(
  provider: ProviderDefinition,
  response: Response,
): Promise<MorseError> {
  const error = await failure(provider, response);
  if (error.kind === "auth") {
    return new MorseError("auth", "OpenCode service rejected the password");
  }
  return error;
}

async function requestJson(
  provider: ProviderDefinition,
  url: string,
  config: OpenCodeServerConfig,
  signal: AbortSignal | undefined,
  init: RequestInit = {},
): Promise<unknown> {
  let response: Response;
  try {
    response = await fetch(url, {
      ...init,
      headers: {
        "content-type": "application/json",
        accept: "application/json",
        ...authHeaders(config),
        ...init.headers,
      },
      signal,
    });
  } catch (cause) {
    if (signal?.aborted) {
      throw new MorseError("cancelled", "OpenCode request aborted");
    }
    throw new MorseError(
      "network",
      `could not reach the OpenCode server: ${String(cause)}`,
    );
  }
  if (!response.ok) throw await serverFailure(provider, response);
  const text = await response.text();
  if (text === "") return undefined;
  try {
    const parsed: unknown = JSON.parse(text);
    return parsed;
  } catch (cause) {
    throw new MorseError(
      "provider",
      `OpenCode server returned malformed JSON: ${String(cause)}`,
    );
  }
}

function parseModel(raw: Record<string, unknown>): LocalModel | undefined {
  if (stringOf(raw, "providerID") !== "opencode") return undefined;
  const externalId =
    stringOf(raw, "modelID") ?? stringOf(raw, "id") ?? undefined;
  if (externalId === undefined || externalId === "") return undefined;
  const limit = isRecord(raw["limit"]) ? raw["limit"] : {};
  const text = JSON.stringify(raw).toLowerCase();
  return {
    externalId,
    displayName: stringOf(raw, "name") ?? externalId,
    contextWindow: numberOr(limit, "context", 128_000),
    reasoningLevels:
      text.includes("reason") || text.includes("think")
        ? ["low", "medium", "high"]
        : [],
  };
}

async function fetchModels(
  provider: ProviderDefinition,
  secret: string,
  signal?: AbortSignal,
): Promise<readonly DiscoveredModel[]> {
  const scoped = localProvider(provider);
  const config: OpenCodeServerConfig = {
    baseUrl: serverBaseUrl(scoped),
    password: servicePassword(scoped, secret),
  };
  const body = await requestJson(
    scoped,
    urlOf(config.baseUrl, "/api/model"),
    config,
    signal,
  );
  if (!isRecord(body) || !Array.isArray(body["data"])) {
    throw new MorseError(
      "provider",
      "OpenCode server model catalog had no data",
    );
  }
  const models: readonly LocalModel[] = body["data"]
    .filter((raw): raw is Record<string, unknown> => isRecord(raw))
    .map(parseModel)
    .filter((model): model is LocalModel => model !== undefined);
  const filtered = provider.defaultModelPattern
    ? models.filter(
        (model) => provider.defaultModelPattern?.test(model.externalId) ?? true,
      )
    : models;
  return filtered.map((model, index) => ({
    ...model,
    priority: index + 1,
    supportedInApi: true,
  }));
}

function historyText(history: readonly HistoryItem[]): string {
  return history
    .map((item) => {
      if ("kind" in item) {
        const args =
          "args" in item.call
            ? JSON.stringify(item.call.args)
            : item.call.argsError;
        const result = item.result.ok ? item.result.output : item.result.error;
        return `Tool ${item.call.name} arguments: ${args}\nTool ${item.call.name} result: ${result}`;
      }
      const role = item.role === "summary" ? "Summary" : item.role;
      return `${role.charAt(0).toUpperCase()}${role.slice(1)}: ${item.text}`;
    })
    .join("\n");
}

function turnPrompt(input: RoutedTurnRequest): string {
  const tools: readonly ToolSchema[] = input.request.tools;
  if (tools.length === 0) {
    return [
      input.request.instructions,
      "",
      "Conversation:",
      historyText(input.request.history),
    ].join("\n");
  }
  return [
    input.request.instructions,
    "",
    "Reply with one JSON object only. Do not use markdown.",
    'Shape: {"text":"...","calls":[{"id":"call_1","name":"tool_name","args":{}}]}',
    "Use calls for tool execution. Set calls to [] when no tool is needed.",
    "Only use tool names from the list below.",
    "",
    `Available tools (JSON Schema):\n${JSON.stringify(tools, null, 2)}`,
    "",
    "Conversation:",
    historyText(input.request.history),
  ].join("\n");
}

function jsonObject(raw: string): Record<string, unknown> | undefined {
  const trimmed = raw.trim();
  const first = trimmed.indexOf("{");
  const last = trimmed.lastIndexOf("}");
  const candidates =
    first !== -1 && last > first
      ? [trimmed, trimmed.slice(first, last + 1)]
      : [trimmed];
  for (const candidate of candidates) {
    try {
      const parsed: unknown = JSON.parse(candidate);
      if (isRecord(parsed)) return parsed;
    } catch {
      continue;
    }
  }
  return undefined;
}

function decodeTurn(
  raw: string,
  tools: readonly ToolSchema[],
): { readonly text: string; readonly calls: readonly ToolCall[] } {
  const object = jsonObject(raw);
  if (object === undefined) return { text: raw, calls: [] };
  const text = stringOf(object, "text") ?? "";
  const allowed = new Set(tools.map((tool) => tool.name));
  const calls: ToolCall[] = [];
  const rawCalls = object["calls"];
  if (Array.isArray(rawCalls)) {
    for (const rawCall of rawCalls) {
      if (!isRecord(rawCall)) continue;
      const name = stringOf(rawCall, "name") ?? "";
      if (!allowed.has(name)) continue;
      const id = stringOf(rawCall, "id") ?? `call_${calls.length + 1}`;
      const args = rawCall["args"] ?? rawCall["arguments"] ?? {};
      const encoded = typeof args === "string" ? args : JSON.stringify(args);
      calls.push(toolCallFrom(id, name, encoded));
    }
  }
  return { text, calls };
}

async function openEventStream(
  config: OpenCodeServerConfig,
  signal: AbortSignal,
): Promise<Response> {
  let response: Response;
  try {
    response = await fetch(urlOf(config.baseUrl, "/api/event"), {
      headers: { accept: "text/event-stream", ...authHeaders(config) },
      signal,
    });
  } catch (cause) {
    if (signal.aborted) {
      throw new MorseError("cancelled", "OpenCode request aborted");
    }
    throw new MorseError(
      "network",
      `could not reach the OpenCode server: ${String(cause)}`,
    );
  }
  if (!response.ok) {
    throw new MorseError(
      "provider",
      `OpenCode event stream failed (${response.status})`,
    );
  }
  if (response.body === null) {
    throw new MorseError("provider", "OpenCode event stream returned no body");
  }
  return response;
}

async function* parseEventSse(
  body: ReadableStream<Uint8Array>,
): AsyncGenerator<SseEvent> {
  let event = "message";
  let data: string[] = [];
  for await (const raw of parseSse(body)) {
    const chunk = raw.replaceAll("\r\n", "\n");
    for (const line of chunk.split("\n")) {
      if (line.startsWith("event:")) {
        event = line.slice(6).trim();
        continue;
      }
      if (line.startsWith("data:")) {
        const value = line.slice(5);
        data.push(value.startsWith(" ") ? value.slice(1) : value);
      }
    }
    if (data.length > 0) {
      yield { event, data: data.join("\n") };
      event = "message";
      data = [];
    }
  }
}

function decodeEvent(data: string): Record<string, unknown> | undefined {
  try {
    const parsed: unknown = JSON.parse(data);
    return isRecord(parsed) ? parsed : undefined;
  } catch {
    return undefined;
  }
}

function structuredErrorMessage(value: unknown): string {
  if (!isRecord(value)) return "OpenCode session failed";
  const detail = isRecord(value["data"]) ? value["data"] : {};
  const message = stringOf(detail, "message") ?? stringOf(value, "message");
  return message === undefined || message === ""
    ? "OpenCode session failed"
    : message;
}

async function streamPromptTurn(input: RoutedTurnRequest): Promise<TurnOutput> {
  const scoped = localProvider(input.provider);
  const config: OpenCodeServerConfig = {
    baseUrl: serverBaseUrl(scoped),
    password: servicePassword(scoped, input.secret),
  };
  const request = input.request;
  const linked = linkSignal(request.signal, request.stallMs ?? 120_000);
  linked.reset();

  try {
    const created = await requestJson(
      scoped,
      urlOf(config.baseUrl, "/api/session"),
      config,
      linked.signal,
      {
        method: "POST",
        body: JSON.stringify({ title: `morse ${request.cacheKey}` }),
      },
    );
    if (!isRecord(created) || !isRecord(created["data"])) {
      throw new MorseError(
        "provider",
        "OpenCode server did not create a session",
      );
    }
    const sessionId = stringOf(created["data"], "id");
    if (sessionId === undefined || sessionId === "") {
      throw new MorseError(
        "provider",
        "OpenCode server returned no session id",
      );
    }
    const sessionPath = `/api/session/${encodeURIComponent(sessionId)}`;
    await requestJson(
      scoped,
      urlOf(config.baseUrl, `${sessionPath}/model`),
      config,
      linked.signal,
      {
        method: "POST",
        body: JSON.stringify({
          model: { providerID: "opencode", id: input.externalId },
        }),
      },
    );

    const eventResponse = await openEventStream(config, linked.signal);
    let text = "";
    let usage: Usage = { inputTokens: 0, outputTokens: 0 };
    let failed: MorseError | undefined;
    const events = (async () => {
      for await (const frame of parseEventSse(
        eventResponse.body as ReadableStream<Uint8Array>, // typed-ok: the event stream response carries a body by construction
      )) {
        linked.reset();
        const event = decodeEvent(frame.data);
        if (event === undefined) continue;
        const type = stringOf(event, "type") ?? frame.event;
        const data = isRecord(event["data"]) ? event["data"] : {};
        const eventSession = stringOf(data, "sessionID");
        if (eventSession !== undefined && eventSession !== sessionId) continue;
        if (type === "session.text.delta") {
          const delta = stringOf(data, "delta") ?? "";
          if (delta !== "") {
            text += delta;
            request.onDelta({ kind: "text", text: delta });
          }
          continue;
        }
        if (type === "session.reasoning.delta") {
          const delta = stringOf(data, "delta") ?? "";
          if (delta !== "") request.onDelta({ kind: "reasoning", text: delta });
          continue;
        }
        if (type === "session.step.ended") {
          const tokens = isRecord(data["tokens"]) ? data["tokens"] : {};
          usage = {
            inputTokens: numberOr(tokens, "input", usage.inputTokens),
            outputTokens: numberOr(tokens, "output", usage.outputTokens),
          };
          continue;
        }
        if (type === "session.execution.failed") {
          failed = new MorseError(
            "provider",
            structuredErrorMessage(data["error"]),
          );
          break;
        }
        if (
          type === "session.execution.succeeded" ||
          type === "session.idle" ||
          type === "session.step.failed"
        ) {
          if (type === "session.step.failed" && failed === undefined) {
            failed = new MorseError("provider", "OpenCode session step failed");
          }
          break;
        }
      }
    })();

    linked.reset();
    await requestJson(
      scoped,
      urlOf(config.baseUrl, `${sessionPath}/prompt`),
      config,
      linked.signal,
      {
        method: "POST",
        body: JSON.stringify({ text: turnPrompt(input), resume: false }),
      },
    );
    await events;
    if (failed !== undefined) throw failed;
    if (request.signal.aborted || linked.stalled()) {
      throw new MorseError("cancelled", "OpenCode request aborted");
    }
    return { text, calls: [], continuation: [], usage };
  } catch (cause) {
    if (linked.stalled() || request.signal.aborted) {
      throw new MorseError("cancelled", "OpenCode request aborted");
    }
    throw cause;
  } finally {
    linked.clear();
  }
}

async function streamGenerateTurn(
  input: RoutedTurnRequest,
): Promise<TurnOutput> {
  const scoped = localProvider(input.provider);
  const config: OpenCodeServerConfig = {
    baseUrl: serverBaseUrl(scoped),
    password: servicePassword(scoped, input.secret),
  };
  const request = input.request;
  const linked = linkSignal(request.signal, request.stallMs ?? 120_000);
  linked.reset();

  try {
    const created = await requestJson(
      scoped,
      urlOf(config.baseUrl, "/api/session"),
      config,
      linked.signal,
      {
        method: "POST",
        body: JSON.stringify({ title: `morse ${request.cacheKey}` }),
      },
    );
    if (!isRecord(created) || !isRecord(created["data"])) {
      throw new MorseError(
        "provider",
        "OpenCode server did not create a session",
      );
    }
    const sessionId = stringOf(created["data"], "id");
    if (sessionId === undefined || sessionId === "") {
      throw new MorseError(
        "provider",
        "OpenCode server returned no session id",
      );
    }
    const sessionPath = `/api/session/${encodeURIComponent(sessionId)}`;
    await requestJson(
      scoped,
      urlOf(config.baseUrl, `${sessionPath}/model`),
      config,
      linked.signal,
      {
        method: "POST",
        body: JSON.stringify({
          model: { providerID: "opencode", id: input.externalId },
        }),
      },
    );

    linked.reset();
    const generated = await requestJson(
      scoped,
      urlOf(config.baseUrl, `${sessionPath}/generate`),
      config,
      linked.signal,
      {
        method: "POST",
        body: JSON.stringify({ prompt: turnPrompt(input) }),
      },
    );
    linked.reset();
    if (!isRecord(generated) || !isRecord(generated["data"])) {
      throw new MorseError(
        "provider",
        "OpenCode server returned no generation",
      );
    }
    const data = generated["data"];
    const tokens = isRecord(data["tokens"]) ? data["tokens"] : {};
    const usage: Usage = {
      inputTokens: numberOr(tokens, "input", 0),
      outputTokens: numberOr(tokens, "output", 0),
    };
    const decoded = decodeTurn(stringOf(data, "text") ?? "", request.tools);
    if (decoded.text !== "") {
      request.onDelta({ kind: "text", text: decoded.text });
    }
    return {
      text: decoded.text,
      calls: decoded.calls,
      continuation: [],
      usage,
    };
  } catch (cause) {
    if (linked.stalled() || request.signal.aborted) {
      throw new MorseError("cancelled", "OpenCode request aborted");
    }
    throw cause;
  } finally {
    linked.clear();
  }
}

async function streamTurn(input: RoutedTurnRequest): Promise<TurnOutput> {
  if (input.request.tools.length === 0) {
    return streamPromptTurn(input);
  }
  return streamGenerateTurn(input);
}

export const opencodeServerAdapter: ProviderAdapter = {
  protocol: "opencode-server",
  fetchModels,
  streamTurn,
};
