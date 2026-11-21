import { expect, test } from "bun:test";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createAgent } from "./agent";
import { MorseError } from "./errors";
import { hot } from "./hot";
import { requestTurn } from "./provider";
import type { AccountId } from "./types";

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
      auto_compact_token_limit: null,
      base_instructions: "",
      supported_reasoning_levels: [{ effort: "low" }],
      priority: 1,
      supported_in_api: true,
    },
  ],
};

function sse(events: readonly unknown[]): Response {
  const body = events
    .map((event) => `data: ${JSON.stringify(event)}\n\n`)
    .join("");
  return new Response(body, {
    headers: { "content-type": "text/event-stream" },
  });
}

test("the loop runs a tool, feeds the result back, and returns the final answer", async () => {
  const workspace = await mkdtemp(join(tmpdir(), "morse-loop-"));
  await writeFile(join(workspace, "note.txt"), "the file says hello\n");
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

  const bodies: string[] = [];
  const server = Bun.serve({
    port: 0,
    async fetch(request) {
      const url = new URL(request.url);
      if (url.pathname.endsWith("/models")) {
        return Response.json(CATALOG);
      }
      if (url.pathname.endsWith("/responses")) {
        bodies.push(await request.text());
        if (bodies.length === 1) {
          return sse([
            {
              type: "response.output_item.done",
              item: {
                type: "function_call",
                call_id: "call_1",
                name: "read",
                arguments: JSON.stringify({ path: "note.txt" }),
              },
            },
            {
              type: "response.completed",
              response: { usage: { input_tokens: 10, output_tokens: 5 } },
            },
          ]);
        }
        return sse([
          {
            type: "response.output_text.delta",
            delta: "the note says hello",
          },
          {
            type: "response.completed",
            response: { usage: { input_tokens: 20, output_tokens: 6 } },
          },
        ]);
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
      approve: async () => true,
    });

    const result = await agent.run("read note.txt");

    expect(result.stopReason).toBe("end_turn");
    expect(result.text).toBe("the note says hello");
    expect(result.usage.inputTokens).toBe(30);
    expect(result.usage.outputTokens).toBe(11);

    expect(bodies.length).toBe(2);
    expect(bodies[0]).toContain("read note.txt");
    expect(bodies[0]).toContain('"name":"read"');
    expect(bodies[1]).toContain('"type":"function_call"');
    expect(bodies[1]).toContain('"type":"function_call_output"');
    expect(bodies[1]).toContain("the file says hello");
  } finally {
    server.stop(true);
  }
});

test("the loop stops when the model asks for no tools", async () => {
  const workspace = await mkdtemp(join(tmpdir(), "morse-loop-"));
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
      return sse([
        { type: "response.output_text.delta", delta: "nothing to do" },
        {
          type: "response.completed",
          response: { usage: { input_tokens: 3, output_tokens: 2 } },
        },
      ]);
    },
  });

  try {
    const agent = createAgent({
      cwd: workspace,
      authFile,
      baseUrl: `http://localhost:${server.port}/backend-api/codex`,
      reasoning: { effort: "low" },
    });

    const result = await agent.run("say nothing");
    expect(result.stopReason).toBe("end_turn");
    expect(result.text).toBe("nothing to do");
  } finally {
    server.stop(true);
  }
});

test("the agent calls the provider through the hot slot, so a reloaded provider takes effect", async () => {
  const workspace = await mkdtemp(join(tmpdir(), "morse-loop-"));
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
      return sse([
        { type: "response.output_text.delta", delta: "unused" },
        {
          type: "response.completed",
          response: { usage: { input_tokens: 1, output_tokens: 1 } },
        },
      ]);
    },
  });

  const original = hot.requestTurn;
  let calls = 0;
  hot.requestTurn = (async () => {
    calls += 1;
    return {
      text: "from the reloaded provider",
      calls: [],
      continuation: [],
      usage: { inputTokens: 1, outputTokens: 1 },
    };
  }) as typeof hot.requestTurn;

  try {
    const agent = createAgent({
      cwd: workspace,
      authFile,
      baseUrl: `http://localhost:${server.port}/backend-api/codex`,
      reasoning: { effort: "low" },
    });
    const result = await agent.run("hello");
    expect(calls).toBe(1);
    expect(result.text).toBe("from the reloaded provider");
  } finally {
    hot.requestTurn = original;
    server.stop(true);
  }
});

test("a run that hits the turn limit still returns the last answer", async () => {
  const workspace = await mkdtemp(join(tmpdir(), "morse-loop-"));
  await writeFile(join(workspace, "note.txt"), "hello\n");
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
      return sse([
        { type: "response.output_text.delta", delta: "partial answer" },
        {
          type: "response.output_item.done",
          item: {
            type: "function_call",
            call_id: "call_1",
            name: "read",
            arguments: JSON.stringify({ path: "note.txt" }),
          },
        },
        {
          type: "response.completed",
          response: { usage: { input_tokens: 10, output_tokens: 5 } },
        },
      ]);
    },
  });

  try {
    const agent = createAgent({
      cwd: workspace,
      authFile,
      baseUrl: `http://localhost:${server.port}/backend-api/codex`,
      reasoning: { effort: "low" },
      maxTurns: 1,
    });
    const result = await agent.run("read note.txt");
    expect(result.stopReason).toBe("turn_limit");
    expect(result.text).toBe("partial answer");
  } finally {
    server.stop(true);
  }
});

test("a run that cannot compact still returns the last answer", async () => {
  const workspace = await mkdtemp(join(tmpdir(), "morse-loop-"));
  await writeFile(join(workspace, "note.txt"), "hello\n");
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

  const smallCatalog = {
    models: [{ ...CATALOG.models[0]!, context_window: 100 }],
  };

  const server = Bun.serve({
    port: 0,
    async fetch(request) {
      const url = new URL(request.url);
      if (url.pathname.endsWith("/models")) return Response.json(smallCatalog);
      return sse([
        { type: "response.output_text.delta", delta: "partial answer" },
        {
          type: "response.output_item.done",
          item: {
            type: "function_call",
            call_id: "call_1",
            name: "read",
            arguments: JSON.stringify({ path: "note.txt" }),
          },
        },
        {
          type: "response.completed",
          response: { usage: { input_tokens: 1000, output_tokens: 5 } },
        },
      ]);
    },
  });

  try {
    const agent = createAgent({
      cwd: workspace,
      authFile,
      baseUrl: `http://localhost:${server.port}/backend-api/codex`,
      reasoning: { effort: "low" },
      maxTurns: 2,
    });
    const result = await agent.run("read note.txt");
    expect(result.stopReason).toBe("context_limit");
    expect(result.text).toBe("partial answer");
  } finally {
    server.stop(true);
  }
});

test("an aborted run stops as cancelled, not as a network error", async () => {
  const workspace = await mkdtemp(join(tmpdir(), "morse-loop-"));
  const agent = createAgent({ cwd: workspace });
  const controller = new AbortController();
  controller.abort();
  let caught: unknown;
  try {
    await agent.run("hello", { signal: controller.signal });
  } catch (error) {
    caught = error;
  }
  expect(caught).toBeInstanceOf(MorseError);
  expect((caught as MorseError).kind).toBe("cancelled");
});

test("an aborted provider call throws cancelled", async () => {
  const controller = new AbortController();
  controller.abort();
  let caught: unknown;
  try {
    await requestTurn({
      history: [],
      model: { slug: "test-model" },
      effort: "low",
      summaries: false,
      tools: [],
      instructions: "",
      cacheKey: "test",
      bearer: "token",
      account: "acct_test" as AccountId,
      signal: controller.signal,
      baseUrl: "http://127.0.0.1:1/responses",
      onDelta: () => {},
    });
  } catch (error) {
    caught = error;
  }
  expect(caught).toBeInstanceOf(MorseError);
  expect((caught as MorseError).kind).toBe("cancelled");
});
