import { expect, test } from "bun:test";
import type { SessionEvent } from "@morse/protocol";
import { createHttpEndpoint, createTranslator } from "./http-endpoint";

function sseResponse(frames: readonly string[]): Response {
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const frame of frames) controller.enqueue(encoder.encode(frame));
      controller.close();
    },
  });
  return new Response(stream, {
    headers: { "content-type": "text/event-stream" },
  });
}

const runFrames = [
  `id: 1\ndata: ${JSON.stringify({ type: "run_start" })}\n\n`,
  `id: 2\ndata: ${JSON.stringify({ type: "assistant_text_delta", text: "he" })}\n\n`,
  `id: 3\ndata: ${JSON.stringify({ type: "assistant_text_delta", text: "llo" })}\n\n`,
  `id: 4\ndata: ${JSON.stringify({ type: "tool_call", call: { name: "read", args: { path: "a.ts" } } })}\n\n`,
  `id: 5\ndata: ${JSON.stringify({ type: "run_complete", stopReason: "end_turn", usage: { inputTokens: 3, outputTokens: 4 }, durationMs: 9, model: "m", contextPercent: 1 })}\n\n`,
];

function fakeFetch(calls: string[]): typeof fetch {
  const impl = async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    calls.push(`${init?.method ?? "GET"} ${url}`);
    if (url.endsWith("/sessions") && init?.method === "POST") {
      return Response.json({ id: "s1", cwd: "/repo", model: "m" });
    }
    if (url.includes("/runs")) return sseResponse(runFrames);
    if (url.includes("/events")) {
      return new Response(new ReadableStream<Uint8Array>({ start() {} }), {
        headers: { "content-type": "text/event-stream" },
      });
    }
    if (url.endsWith("/models")) return Response.json({ models: [] });
    return new Response("nope", { status: 404 });
  };
  return impl as unknown as typeof fetch; // typed-ok: test fake narrows fetch to the routes used here
}

test("translator maps deltas onto one item and drops duplicates", () => {
  const translator = createTranslator();
  const first = translator.translate("s1", 1, {
    type: "assistant_text_delta",
    text: "he",
  });
  const second = translator.translate("s1", 2, {
    type: "assistant_text_delta",
    text: "llo",
  });
  const dup = translator.translate("s1", 2, {
    type: "assistant_text_delta",
    text: "llo",
  });
  expect(first?.itemId).toBe(second?.itemId);
  expect(dup).toBeUndefined();
  const tool = translator.translate("s1", 3, {
    type: "tool_call",
    call: { name: "read", args: {} },
  });
  expect(tool?.type).toBe("tool.call");
});

test("session.create then turn.submit streams translated events", async () => {
  const calls: string[] = [];
  const endpoint = createHttpEndpoint({
    baseUrl: "http://server.test/api",
    getToken: () => "tok",
    fetchFn: fakeFetch(calls),
  });
  const created = await endpoint.request({
    jsonrpc: "2.0",
    method: "session.create",
    id: 1,
    params: { cwd: "/repo" },
  });
  expect(created.error).toBeUndefined();
  expect(endpoint.sessionId).toBe("s1");

  const events: SessionEvent[] = [];
  const unsubscribe = endpoint.subscribe(0, (event) => events.push(event));
  const submitted = await endpoint.request({
    jsonrpc: "2.0",
    method: "turn.submit",
    id: 2,
    params: { sessionId: "s1", text: "hi" },
  });
  unsubscribe();
  expect(submitted.error).toBeUndefined();
  expect(events.map((event) => event.type)).toEqual([
    "turn.started",
    "message.delta",
    "message.delta",
    "tool.call",
    "turn.finished",
  ]);
  expect(events[1]?.itemId).toBe(events[2]?.itemId);
  expect(
    calls.some((call) =>
      call.startsWith("POST http://server.test/api/sessions"),
    ),
  ).toBe(true);
  expect(calls.some((call) => call.includes("/runs"))).toBe(true);
});

test("every server event type translates into the known dialect or a documented placeholder", () => {
  const known = new Set<string>([
    "message.user",
    "turn.started",
    "message.delta",
    "tool.call",
    "tool.result",
    "usage.recorded",
    "compaction.applied",
    "turn.finished",
  ]);
  const documentedPlaceholders = new Set([
    "message.reset",
    "checkpoint_failed",
  ]);
  const rawTypes = [
    "user_message",
    "run_start",
    "reasoning_delta",
    "assistant_text_delta",
    "assistant_reset",
    "tool_call",
    "tool_result",
    "usage",
    "compaction",
    "checkpoint_failed",
    "run_complete",
  ];
  const translator = createTranslator();
  rawTypes.forEach((type, index) => {
    const translated = translator.translate("s1", index + 1, {
      type,
      text: "x",
    });
    expect(translated).toBeDefined();
    const outType = translated?.type ?? "";
    expect(known.has(outType) || documentedPlaceholders.has(outType)).toBe(
      true,
    );
  });
});

test("a newer server event version is a typed rejection, not a silent fold", async () => {
  const futureFetch = (async () =>
    sseResponse([
      ": morse-events/99 connected\n\n",
      ...runFrames,
    ])) as unknown as typeof fetch; // typed-ok: test fake narrows fetch to the run route
  const endpoint = createHttpEndpoint({
    baseUrl: "http://server.test/api",
    getToken: () => "tok",
    fetchFn: (async (input: string | URL | Request, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith("/sessions") && init?.method === "POST") {
        return Response.json({ id: "s1", cwd: "/repo", model: "m" });
      }
      return futureFetch(input, init);
    }) as unknown as typeof fetch, // typed-ok: test fake narrows fetch to the routes used here
  });
  await endpoint.request({
    jsonrpc: "2.0",
    method: "session.create",
    id: 1,
    params: {},
  });
  const response = await endpoint.request({
    jsonrpc: "2.0",
    method: "turn.submit",
    id: 2,
    params: { sessionId: "s1", text: "hi" },
  });
  expect(response.error?.code).toBe(-32001);
  expect(response.error?.data).toMatchObject({ kind: "version_rejected" });
});

test("unsupported methods return a typed not-implemented error", async () => {
  const endpoint = createHttpEndpoint({
    baseUrl: "http://server.test/api",
    getToken: () => "tok",
    fetchFn: fakeFetch([]),
  });
  const response = await endpoint.request({
    jsonrpc: "2.0",
    method: "session.reset",
    id: 9,
    params: { sessionId: "s1" },
  });
  expect(response.error?.code).toBe(-32000);
});

test("switching sessions restarts sequence folding for the new session", async () => {
  let createdCount = 0;
  const impl = async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    if (url.endsWith("/sessions") && init?.method === "POST") {
      createdCount += 1;
      return Response.json({
        id: `s${createdCount}`,
        cwd: "/repo",
        model: "m",
      });
    }
    if (url.includes("/runs")) return sseResponse(runFrames);
    if (url.includes("/events")) {
      return new Response(new ReadableStream<Uint8Array>({ start() {} }), {
        headers: { "content-type": "text/event-stream" },
      });
    }
    return new Response("nope", { status: 404 });
  };
  const endpoint = createHttpEndpoint({
    baseUrl: "http://server.test/api",
    getToken: () => "tok",
    fetchFn: impl as unknown as typeof fetch, // typed-ok: test fake narrows fetch to the routes used here
  });
  const events: SessionEvent[] = [];
  await endpoint.request({
    jsonrpc: "2.0",
    method: "session.create",
    id: 1,
    params: {},
  });
  const unsubscribe = endpoint.subscribe(0, (event) => events.push(event));
  await endpoint.request({
    jsonrpc: "2.0",
    method: "turn.submit",
    id: 2,
    params: { sessionId: "s1", text: "one" },
  });
  const firstCount = events.length;
  expect(firstCount).toBeGreaterThan(0);

  await endpoint.request({
    jsonrpc: "2.0",
    method: "session.create",
    id: 3,
    params: {},
  });
  expect(endpoint.sessionId).toBe("s2");
  await endpoint.request({
    jsonrpc: "2.0",
    method: "turn.submit",
    id: 4,
    params: { sessionId: "s2", text: "two" },
  });
  unsubscribe();
  // The second session replays seqs from 1. They fold again instead
  // of reading as duplicates of the first session.
  expect(events.length).toBe(firstCount * 2);
  expect(
    events.slice(firstCount).every((event) => event.sessionId === "s2"),
  ).toBe(true);
});
