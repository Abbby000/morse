import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { createCoreRuntime, type AccountId, type Deps } from "@morse/core";
import {
  createTokenSource,
  fetchModels,
  requestTurn,
} from "@morse/adapters-codex";
import {
  nodeFileSystem,
  resolveShell,
  spawnCommandRunner,
} from "@morse/adapters-local";
import { scriptedProvider } from "../providers/scripted.ts";
import { createAgent } from "./agent";

function fakeToken(expiresInSeconds: number): string {
  const header = Buffer.from(JSON.stringify({ alg: "none" })).toString(
    "base64url",
  );
  const payload = Buffer.from(
    JSON.stringify({ exp: Math.floor(Date.now() / 1000) + expiresInSeconds }),
  ).toString("base64url");
  return `${header}.${payload}.signature`;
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
  const credentials = createTokenSource(authFile);
  const runtime = createCoreRuntime();
  return {
    model: { streamTurn: (request) => requestTurn({ ...request, baseUrl }) },
    credentials,
    models: { list: () => fetchModels(credentials, baseUrl) },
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

/** Starts a fake Codex backend; the handler decides the response per request. */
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
