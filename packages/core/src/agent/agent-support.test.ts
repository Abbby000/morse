import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import {
  createCoreRuntime,
  type AccountId,
  type Deps,
  type ModelInfo,
  type ToolCall,
  type TurnRequest,
} from "@morse/core";
import {
  nodeFileSystem,
  resolveShell,
  spawnCommandRunner,
} from "@morse/adapters-local";
import { scriptedProvider } from "../providers/scripted.ts";
import { createAgent } from "./agent";
import { MorseError } from "./errors";

function fakeToken(expiresInSeconds: number): string {
  const header = Buffer.from(JSON.stringify({ alg: "none" })).toString(
    "base64url",
  );
  const payload = Buffer.from(
    JSON.stringify({ exp: Math.floor(Date.now() / 1000) + expiresInSeconds }),
  ).toString("base64url");
  return `${header}.${payload}.signature`;
}

function testCredentials(authFile: string): Deps["credentials"] {
  return {
    async access() {
      const raw = JSON.parse(await readFile(authFile, "utf8")) as {
        tokens: { access_token: string; account_id: string };
      };
      return {
        bearer: raw.tokens.access_token,
        account: raw.tokens.account_id as AccountId, // typed-ok: test fixture id
      };
    },
    async invalidate() {},
  };
}

async function testFetchModels(
  credentials: Deps["credentials"],
  baseUrl: string,
): Promise<ModelInfo[]> {
  const { bearer, account } = await credentials.access();
  const response = await fetch(`${baseUrl}/models`, {
    headers: {
      authorization: `Bearer ${bearer}`,
      "chatgpt-account-id": account,
    },
  });
  if (!response.ok) {
    throw new MorseError(
      "provider",
      `models HTTP ${response.status}`,
      response.status,
    );
  }
  const data = (await response.json()) as {
    models: Array<{
      slug: string;
      display_name: string;
      context_window: number;
      auto_compact_token_limit: number | null;
      base_instructions: string;
      supported_reasoning_levels: Array<{ effort: string }>;
      priority: number;
      supported_in_api: boolean;
    }>;
  };
  return data.models.map((model) => ({
    slug: model.slug,
    displayName: model.display_name,
    contextWindow: model.context_window,
    autoCompactTokenLimit: model.auto_compact_token_limit,
    baseInstructions: model.base_instructions,
    reasoningLevels: model.supported_reasoning_levels.map(
      (level) => level.effort,
    ),
    priority: model.priority,
    supportedInApi: model.supported_in_api,
  }));
}

function encodeHistory(request: TurnRequest): unknown[] {
  const input: unknown[] = [];
  for (const item of request.history) {
    if ("role" in item && item.role === "user") {
      input.push({
        type: "message",
        role: "user",
        content: [{ type: "input_text", text: item.text }],
      });
    } else if ("role" in item && item.role === "assistant") {
      if (item.continuation && item.continuation.length > 0) {
        input.push(...item.continuation);
      }
      input.push({
        type: "message",
        role: "assistant",
        content: [{ type: "output_text", text: item.text }],
      });
    } else if ("role" in item && item.role === "summary") {
      input.push({
        type: "message",
        role: "developer",
        content: [{ type: "input_text", text: item.text }],
      });
    } else if ("kind" in item && item.kind === "tool_round") {
      input.push({
        type: "function_call",
        call_id: item.call.id,
        name: item.call.name,
        arguments: JSON.stringify("args" in item.call ? item.call.args : {}),
      });
      input.push({
        type: "function_call_output",
        call_id: item.call.id,
        output: item.result.ok ? item.result.output : item.result.error,
      });
    }
  }
  return input;
}

async function testRequestTurn(
  request: TurnRequest & { baseUrl: string },
): ReturnType<Deps["model"]["streamTurn"]> {
  const response = await fetch(`${request.baseUrl}/responses`, {
    method: "POST",
    signal: request.signal,
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${request.bearer}`,
      "chatgpt-account-id": request.account,
    },
    body: JSON.stringify({
      model: request.model.slug,
      instructions: request.instructions,
      input: encodeHistory(request),
      tools: request.tools,
      prompt_cache_key: request.cacheKey,
      stream: true,
    }),
  });
  if (!response.ok) {
    const kind = response.status === 401 ? "auth" : "provider";
    throw new MorseError(kind, `HTTP ${response.status}`, response.status, {
      retryable: response.status === 429 || response.status >= 500,
    });
  }
  const raw = await response.text();
  let text = "";
  const calls: ToolCall[] = [];
  const continuation: unknown[] = [];
  let inputTokens = 0;
  let outputTokens = 0;
  for (const line of raw.split("\n")) {
    if (!line.startsWith("data:")) continue;
    const payload = line.slice(5).trim();
    if (payload === "" || payload === "[DONE]") continue;
    const event = JSON.parse(payload) as {
      type: string;
      delta?: string;
      item?: {
        type?: string;
        call_id?: string;
        name?: string;
        arguments?: string;
      };
      response?: {
        usage?: { input_tokens?: number; output_tokens?: number };
      };
    };
    if (event.type === "response.output_text.delta" && event.delta) {
      text += event.delta;
      request.onDelta({ kind: "text", text: event.delta });
    } else if (event.type === "response.output_item.done" && event.item) {
      if (event.item.type === "function_call" && event.item.name) {
        calls.push({
          id: event.item.call_id ?? "call_1",
          name: event.item.name,
          args: JSON.parse(event.item.arguments ?? "{}") as Record<
            string,
            unknown
          >,
        });
      } else {
        continuation.push(event.item);
      }
    } else if (event.type === "response.completed" && event.response?.usage) {
      inputTokens = event.response.usage.input_tokens ?? 0;
      outputTokens = event.response.usage.output_tokens ?? 0;
    }
  }
  return {
    text,
    calls,
    continuation,
    usage: { inputTokens, outputTokens },
  };
}

export const CATALOG = {
  models: [
    {
      slug: "test-model",
      display_name: "Test Model",
      context_window: 272000,
      auto_compact_token_limit: null,
      base_instructions: "",
      supported_reasoning_levels: [{ effort: "low" }],
      priority: 1,
      supported_in_api: true,
    },
  ],
};

export const MODEL_INFO = {
  slug: "test-model",
  displayName: "Test Model",
  contextWindow: 272000,
  autoCompactTokenLimit: null,
  baseInstructions: "",
  reasoningLevels: ["low"],
  priority: 1,
  supportedInApi: true,
};

export function sse(events: readonly unknown[]): Response {
  const body = events
    .map((event) => `data: ${JSON.stringify(event)}\n\n`)
    .join("");
  return new Response(body, {
    headers: { "content-type": "text/event-stream" },
  });
}

export async function writeAuthFile(workspace: string): Promise<string> {
  const authFile = join(workspace, "auth.json");
  await writeFile(
    authFile,
    JSON.stringify({
      auth_mode: "chatgpt",
      tokens: {
        access_token: fakeToken(3600),
        refresh_token: "unused",
        account_id: "acct_test",
      },
    }),
  );
  return authFile;
}

export function backendUrl(server: ReturnType<typeof Bun.serve>): string {
  return `http://localhost:${server.port}/backend-api/codex`;
}

export function testDeps(
  authFile: string,
  baseUrl: string,
  overrides: Partial<Deps> = {},
): Deps {
  const credentials = testCredentials(authFile);
  const runtime = createCoreRuntime();
  return {
    model: {
      streamTurn: (request) => testRequestTurn({ ...request, baseUrl }),
    },
    credentials,
    models: { list: () => testFetchModels(credentials, baseUrl) },
    fs: nodeFileSystem(),
    shell: spawnCommandRunner(),
    shellKind: resolveShell(),
    approval: { approve: async () => false },
    tools: runtime.tools,
    instructions: runtime.instructions,
    ...overrides,
  };
}

export function count(haystack: string, needle: string): number {
  return haystack.split(needle).length - 1;
}

export type CodexFetch = (
  request: Request,
  bodies: string[],
) => Response | Promise<Response>;

/** Starts a fake backend; the handler decides the response per request. */
export function startCodexBackend(fetch: CodexFetch): {
  server: ReturnType<typeof Bun.serve>;
  bodies: string[];
} {
  const bodies: string[] = [];
  const server = Bun.serve({
    port: 0,
    fetch: (request) => fetch(request, bodies),
  });
  return { server, bodies };
}

export function scriptedAgent(
  workspace: string,
  script: Parameters<typeof scriptedProvider>[0],
  config: Omit<Parameters<typeof createAgent>[0], "deps">,
) {
  return createAgent({
    cwd: workspace,
    ...config,
    deps: testDeps(join(workspace, "auth.json"), "http://localhost:1", {
      model: scriptedProvider(script),
      credentials: {
        access: async () => ({ bearer: "b", account: "acct" as AccountId }),
        invalidate: async () => {},
      },
      models: { list: async () => [MODEL_INFO] },
    }),
  });
}
