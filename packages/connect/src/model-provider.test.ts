import { expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { TurnRequest } from "@morse/core";
import { createConnectModelProvider, createConnectManager } from "./index";

function startOpenAiFake(): {
  url: string;
  seen: Array<{ path: string; authorization: string | null; body: string }>;
  stop(): void;
} {
  const seen: Array<{
    path: string;
    authorization: string | null;
    body: string;
  }> = [];
  const server = Bun.serve({
    port: 0,
    hostname: "127.0.0.1",
    async fetch(request) {
      const parsed = new URL(request.url);
      seen.push({
        path: parsed.pathname,
        authorization: request.headers.get("authorization"),
        body: request.method === "POST" ? await request.text() : "",
      });
      if (parsed.pathname === "/models") {
        return Response.json({
          data: [{ id: "gpt-test", name: "GPT Test", context_length: 8192 }],
        });
      }
      if (parsed.pathname === "/chat/completions") {
        return new Response(
          [
            `data: ${JSON.stringify({ choices: [{ delta: { content: "hello" } }] })}\n\n`,
            `data: ${JSON.stringify({ choices: [{ delta: { content: " world" } }], usage: { prompt_tokens: 3, completion_tokens: 2 } })}\n\n`,
            "data: [DONE]\n\n",
          ].join(""),
          { headers: { "content-type": "text/event-stream" } },
        );
      }
      return new Response("not found", { status: 404 });
    },
  });
  return {
    url: `http://127.0.0.1:${server.port}`,
    seen,
    stop: () => server.stop(true),
  };
}

test("connect model provider streams a second provider turn and reports usage", async () => {
  const dataDir = mkdtempSync(join(tmpdir(), "morse-connect-provider-"));
  const fake = startOpenAiFake();
  let manager: ReturnType<typeof createConnectManager> | undefined;
  try {
    manager = createConnectManager({
      dataDir,
      baseUrls: { openrouter: fake.url },
    });
    const view = await manager.addKey({
      provider: "openrouter",
      secret: "openrouter-key",
    });
    await manager.use(
      view.keys[0]!.id && view.models.length > 0
        ? view.models[0]!.ref
        : "openrouter/gpt-test",
    );
    const selection = manager.agentSelection();
    expect(selection.backend).toBe("connect");
    const provider = createConnectModelProvider(manager);
    const remote = manager.remoteDeps();
    expect(remote).toBeDefined();
    const credential = await remote!.credentials.access();
    const request: TurnRequest = {
      history: [],
      model: { slug: "openrouter/gpt-test" },
      effort: "low",
      summaries: false,
      tools: [],
      instructions: "answer",
      cacheKey: "k1",
      bearer: credential.bearer,
      account: credential.account,
      signal: new AbortController().signal,
      onDelta: () => undefined,
    };
    const output = await provider.streamTurn(request);
    expect(output.text).toBe("hello world");
    expect(output.usage.inputTokens).toBe(3);
    expect(output.usage.outputTokens).toBe(2);
    expect(fake.seen.some((s) => s.path === "/chat/completions")).toBe(true);
  } finally {
    manager?.close();
    fake.stop();
    rmSync(dataDir, { recursive: true, force: true });
  }
});
