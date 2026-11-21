import { expect, test } from "bun:test";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { configureAdapters, createAgent } from "@morse/core";
import {
  createTokenSource,
  defaultAuthFile,
  fetchModels,
  requestTurn,
} from "@morse/adapters-codex";
import {
  nodeFileSystem,
  resolveShell,
  spawnCommandRunner,
} from "@morse/adapters-local";

configureAdapters({
  requestTurn,
  fetchModels,
  createCredentials: createTokenSource,
  defaultAuthFile,
  fs: nodeFileSystem(),
  shell: spawnCommandRunner(),
  shellKind: resolveShell(),
});

function fakeToken(expiresInSeconds: number): string {
  const header = Buffer.from(JSON.stringify({ alg: "none" })).toString(
    "base64url",
  );
  const payload = Buffer.from(
    JSON.stringify({ exp: Math.floor(Date.now() / 1000) + expiresInSeconds }),
  ).toString("base64url");
  return `${header}.${payload}.signature`;
}

const CATALOG = {
  models: [
    {
      slug: "test-model",
      display_name: "Test Model",
      context_window: 272000,
      supported_in_api: true,
      priority: 1,
    },
  ],
};

test("agent.run() against a fake Codex backend returns the streamed answer", async () => {
  const workspace = await mkdtemp(join(tmpdir(), "morse-cli-index-"));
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

  const server = Bun.serve({
    port: 0,
    async fetch(request) {
      const url = new URL(request.url);
      if (url.pathname.endsWith("/models")) return Response.json(CATALOG);
      if (url.pathname.endsWith("/responses")) {
        const body =
          'data: {"type":"response.output_text.delta","delta":"hello from the fake backend"}\n\n' +
          'data: {"type":"response.completed","response":{"usage":{"input_tokens":2,"output_tokens":4}}}\n\n';
        return new Response(body, {
          headers: { "content-type": "text/event-stream" },
        });
      }
      return new Response("not found", { status: 404 });
    },
  });

  try {
    const agent = createAgent({
      cwd: workspace,
      authFile,
      baseUrl: `http://localhost:${server.port}/backend-api/codex`,
      reasoning: { effort: "low" },
    });
    const result = await agent.run("hello");
    expect(result.stopReason).toBe("end_turn");
    expect(result.text).toBe("hello from the fake backend");
  } finally {
    server.stop(true);
  }
});
