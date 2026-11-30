import { expect, test } from "bun:test";
import type { AccountId, ToolCall, TurnRequest } from "@morse/core";
import { MorseError } from "@morse/core/errors";
import { requestTurn } from "./provider";

function sse(events: readonly unknown[]): Response {
  const body = events
    .map((event) => `data: ${JSON.stringify(event)}\n\n`)
    .join("");
  return new Response(body, {
    headers: { "content-type": "text/event-stream" },
  });
}

function makeRequest(baseUrl: string): TurnRequest {
  return {
    history: [],
    model: { slug: "test-model" },
    effort: "low",
    summaries: false,
    tools: [],
    instructions: "",
    cacheKey: "cache-key",
    bearer: "bearer-token",
    account: "acct_test" as AccountId,
    signal: new AbortController().signal,
    baseUrl,
    onDelta: () => {},
  };
}

async function captureError(run: () => Promise<unknown>): Promise<MorseError> {
  try {
    await run();
  } catch (cause) {
    expect(cause).toBeInstanceOf(MorseError);
    return cause as MorseError;
  }
  throw new Error("expected the request to fail, but it succeeded");
}

function onlyCall(calls: readonly ToolCall[]): ToolCall {
  expect(calls.length).toBe(1);
  const call = calls[0];
  if (!call) throw new Error("expected exactly one tool call");
  return call;
}

test("a 401 response raises an auth error", async () => {
  const server = Bun.serve({
    port: 0,
    fetch() {
      return new Response("unauthorized", { status: 401 });
    },
  });

  try {
    const error = await captureError(() =>
      requestTurn(
        makeRequest(`http://localhost:${server.port}/backend-api/codex`),
      ),
    );
    expect(error.kind).toBe("auth");
  } finally {
    server.stop(true);
  }
});

test("a non-2xx response raises a provider error that carries the status", async () => {
  for (const status of [400, 429, 500, 503]) {
    const server = Bun.serve({
      port: 0,
      fetch() {
        return new Response(`upstream said ${status}`, { status });
      },
    });

    try {
      const error = await captureError(() =>
        requestTurn(
          makeRequest(`http://localhost:${server.port}/backend-api/codex`),
        ),
      );
      expect(error.kind).toBe("provider");
      expect(error.message).toContain(String(status));
    } finally {
      server.stop(true);
    }
  }
});

test("tool call arguments that are not valid JSON become an argsError, not an exception", async () => {
  const server = Bun.serve({
    port: 0,
    fetch() {
      return sse([
        {
          type: "response.output_item.done",
          item: {
            type: "function_call",
            call_id: "call_1",
            name: "read",
            arguments: "{not json",
          },
        },
        {
          type: "response.completed",
          response: { usage: { input_tokens: 1, output_tokens: 1 } },
        },
      ]);
    },
  });

  try {
    const output = await requestTurn(
      makeRequest(`http://localhost:${server.port}/backend-api/codex`),
    );
    const call = onlyCall(output.calls);
    expect("args" in call).toBe(false);
    if (!("argsError" in call)) throw new Error("expected an argsError");
    expect(call.argsError).toContain("not valid JSON");
  } finally {
    server.stop(true);
  }
});

test("tool call arguments that are valid JSON but not an object become an argsError", async () => {
  const notObjects = ["[1, 2, 3]", "42", '"a string"', "null", "true"];
  for (const raw of notObjects) {
    // Each case gets its own server so the frame carries the raw arguments.
    const local = Bun.serve({
      port: 0,
      fetch() {
        return sse([
          {
            type: "response.output_item.done",
            item: {
              type: "function_call",
              call_id: "call_1",
              name: "read",
              arguments: raw,
            },
          },
          {
            type: "response.completed",
            response: { usage: { input_tokens: 1, output_tokens: 1 } },
          },
        ]);
      },
    });
    try {
      const output = await requestTurn(
        makeRequest(`http://localhost:${local.port}/backend-api/codex`),
      );
      const call = onlyCall(output.calls);
      expect("args" in call).toBe(false);
      if (!("argsError" in call)) throw new Error("expected an argsError");
      expect(call.argsError).toContain("not a JSON object");
    } finally {
      local.stop(true);
    }
  }
});

test("tool call arguments that are a JSON object come through as parsed args", async () => {
  const server = Bun.serve({
    port: 0,
    fetch() {
      return sse([
        {
          type: "response.output_item.done",
          item: {
            type: "function_call",
            call_id: "call_1",
            name: "read",
            arguments: JSON.stringify({ path: "note.txt", offset: 2 }),
          },
        },
        {
          type: "response.completed",
          response: { usage: { input_tokens: 1, output_tokens: 1 } },
        },
      ]);
    },
  });

  try {
    const output = await requestTurn(
      makeRequest(`http://localhost:${server.port}/backend-api/codex`),
    );
    const call = onlyCall(output.calls);
    expect("argsError" in call).toBe(false);
    if (!("args" in call)) throw new Error("expected parsed args");
    expect(call.args).toEqual({ path: "note.txt", offset: 2 });
    expect(call.name).toBe("read");
    expect(call.id).toBe("call_1");
  } finally {
    server.stop(true);
  }
});

test("a stream that stalls past the watchdog aborts as cancelled", async () => {
  const stalled = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(
        new TextEncoder().encode(
          `data: ${JSON.stringify({ type: "response.output_text.delta", delta: "partial" })}\n\n`,
        ),
      );
      // The stream then stalls without ever closing.
    },
  });
  const server = Bun.serve({
    port: 0,
    fetch: () => new Response(stalled),
  });

  try {
    const error = await captureError(() =>
      requestTurn({
        ...makeRequest(`http://localhost:${server.port}/backend-api/codex`),
        stallMs: 50,
      }),
    );
    expect(error.kind).toBe("cancelled");
  } finally {
    server.stop(true);
  }
});

test("an already aborted request throws cancelled before any network call", async () => {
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
