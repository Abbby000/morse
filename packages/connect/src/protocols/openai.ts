import { MorseError } from "@morse/core/errors";
import type { HistoryItem, ToolSchema, TurnOutput, Usage } from "@morse/core";
import type { DiscoveredModel } from "../domain";
import {
  chatUrl,
  fetchJson,
  fetchStream,
  isRecord,
  linkSignal,
  modelsUrl,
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

type OpenCall = { id: string; name: string; args: string };

function reasoningLevels(entry: Record<string, unknown>): readonly string[] {
  const parameters = Array.isArray(entry["supported_parameters"])
    ? entry["supported_parameters"]
    : [];
  const text = `${JSON.stringify(entry)} ${parameters.join(" ")}`.toLowerCase();
  return text.includes("reason") || text.includes("think")
    ? ["low", "medium", "high"]
    : [];
}

async function fetchModels(
  provider: ProviderDefinition,
  secret: string,
  signal?: AbortSignal,
): Promise<readonly DiscoveredModel[]> {
  const body = await fetchJson(provider, modelsUrl(provider), secret, signal);
  if (!isRecord(body) || !Array.isArray(body["data"])) {
    throw new MorseError(
      "provider",
      `${provider.label} model catalog had no data array`,
    );
  }
  const out: DiscoveredModel[] = [];
  for (const raw of body["data"]) {
    if (!isRecord(raw)) continue;
    const id = stringOf(raw, "id");
    if (id === undefined || id === "") continue;
    out.push({
      externalId: id,
      displayName: stringOf(raw, "name") ?? id,
      contextWindow: numberOr(raw, "context_length", 128_000),
      reasoningLevels: reasoningLevels(raw),
      priority: out.length + 1,
      supportedInApi: true,
    });
  }
  const pattern =
    secret === provider.defaultSecret
      ? provider.defaultModelPattern
      : undefined;
  return pattern === undefined
    ? out
    : out.filter((model) => pattern.test(model.externalId));
}

function encodeHistory(
  history: readonly HistoryItem[],
  instructions: string,
): readonly Record<string, unknown>[] {
  const messages: Record<string, unknown>[] = [
    { role: "system", content: instructions },
  ];
  for (const item of history) {
    if ("kind" in item) {
      const { call, result } = item;
      messages.push({
        role: "assistant",
        content: "",
        tool_calls: [
          {
            id: call.id,
            type: "function",
            function: {
              name: call.name,
              arguments: "args" in call ? JSON.stringify(call.args) : "{}",
            },
          },
        ],
      });
      messages.push({
        role: "tool",
        tool_call_id: call.id,
        content: result.ok ? result.output : `ERROR: ${result.error}`,
      });
      continue;
    }
    if (item.role === "user") {
      messages.push({ role: "user", content: item.text });
      continue;
    }
    if (item.role === "summary") {
      messages.push({
        role: "user",
        content: `Summary of the earlier work in this session:\n${item.text}`,
      });
      continue;
    }
    messages.push({ role: "assistant", content: item.text });
  }
  return messages;
}

function decode(data: string): Record<string, unknown> | null {
  try {
    const parsed: unknown = JSON.parse(data);
    return isRecord(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

async function streamTurn(input: RoutedTurnRequest): Promise<TurnOutput> {
  const request = input.request;
  const linked = linkSignal(request.signal, request.stallMs ?? 120_000);
  const tools: readonly Record<string, unknown>[] = request.tools.map(
    (tool: ToolSchema) => ({
      type: "function",
      function: {
        name: tool.name,
        description: tool.description,
        parameters: tool.parameters,
      },
    }),
  );
  const body: Record<string, unknown> = {
    model: input.externalId,
    stream: true,
    messages: encodeHistory(request.history, request.instructions),
    tools,
    tool_choice: "auto",
    temperature: 0.2,
  };
  if (String(input.provider.id) === "openai") {
    body["stream_options"] = { include_usage: true };
  }

  const response = await fetchStream(
    input.provider,
    chatUrl(input.provider, input.externalId),
    input.secret,
    linked.signal,
    JSON.stringify(body),
  );

  let text = "";
  let usage: Usage = { inputTokens: 0, outputTokens: 0 };
  const calls = new Map<number, OpenCall>();
  try {
    const body = response.body;
    if (body === null) {
      throw new MorseError(
        "provider",
        "The provider returned no response body.",
      );
    }
    for await (const data of parseSse(body)) {
      linked.reset();
      if (data.trim() === "[DONE]") break;
      const frame = decode(data);
      if (frame === null) continue;
      if (isRecord(frame["usage"])) {
        usage = {
          inputTokens: numberOr(
            frame["usage"],
            "prompt_tokens",
            usage.inputTokens,
          ),
          outputTokens: numberOr(
            frame["usage"],
            "completion_tokens",
            usage.outputTokens,
          ),
        };
      }
      const choices = frame["choices"];
      if (!Array.isArray(choices)) continue;
      const first: unknown = choices[0];
      if (!isRecord(first)) continue;
      const delta = isRecord(first["delta"]) ? first["delta"] : {};
      const content = stringOf(delta, "content") ?? "";
      if (content !== "") {
        text += content;
        request.onDelta({ kind: "text", text: content });
      }
      const reasoning =
        stringOf(delta, "reasoning") ??
        stringOf(delta, "reasoning_content") ??
        "";
      if (reasoning !== "") {
        request.onDelta({ kind: "reasoning", text: reasoning });
      }
      const rawCalls = delta["tool_calls"];
      if (!Array.isArray(rawCalls)) continue;
      for (const [position, raw] of rawCalls.entries()) {
        if (!isRecord(raw)) continue;
        const index = numberOr(raw, "index", position);
        const previous = calls.get(index);
        const fn = isRecord(raw["function"]) ? raw["function"] : {};
        calls.set(index, {
          id: stringOf(raw, "id") ?? previous?.id ?? `call_${index}`,
          name: stringOf(fn, "name") ?? previous?.name ?? "",
          args: `${previous?.args ?? ""}${stringOf(fn, "arguments") ?? ""}`,
        });
      }
    }
  } catch (cause) {
    if (linked.stalled() || request.signal.aborted) {
      throw new MorseError(
        "cancelled",
        `${input.provider.label} request aborted`,
      );
    }
    throw cause;
  } finally {
    linked.clear();
  }

  return {
    text,
    calls: [...calls.values()].map((call) =>
      toolCallFrom(call.id, call.name, call.args),
    ),
    continuation: [],
    usage,
  };
}

export const openAiAdapter: ProviderAdapter = {
  protocol: "openai-chat",
  fetchModels,
  streamTurn,
};
