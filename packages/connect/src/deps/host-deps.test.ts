import { expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { TurnRequest } from "@morse/core";
import { connectDeps, createConnectManager } from "../index";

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

test("connect deps stream one provider turn with the stored model id", async () => {
  const dataDir = mkdtempSync(join(tmpdir(), "morse-connect-host-"));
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
    await manager.use(view.models[0]?.ref ?? "openrouter/gpt-test");

    const remote = connectDeps(manager);
    expect(remote).toBeDefined();
    const credential = await remote!.credentials.access();
    const request: TurnRequest = {
      history: [],
      model: { slug: view.models[0]?.ref ?? "openrouter/gpt-test" },
      effort: "low",
      summaries: false,
      tools: [],
      instructions: "answer",
      cacheKey: "k1",
      ...credential,
      signal: new AbortController().signal,
      onDelta: () => undefined,
    };

    const output = await remote!.model.streamTurn(request);
    expect(output.text).toBe("hello world");
    expect(output.usage.inputTokens).toBe(3);
    expect(output.usage.outputTokens).toBe(2);

    const completion = fake.seen.find(
      (entry) => entry.path === "/chat/completions",
    );
    expect(completion).toBeDefined();
    expect(JSON.parse(completion!.body).model).toBe("gpt-test");
  } finally {
    manager?.close();
    fake.stop();
    rmSync(dataDir, { recursive: true, force: true });
  }
});

test("connect deps are absent for the Codex backend", async () => {
  const dataDir = mkdtempSync(join(tmpdir(), "morse-connect-host-"));
  const manager = createConnectManager({ dataDir });
  try {
    expect(connectDeps(manager)).toBeUndefined();
    expect(connectDeps(undefined)).toBeUndefined();
  } finally {
    manager.close();
    rmSync(dataDir, { recursive: true, force: true });
  }
});
