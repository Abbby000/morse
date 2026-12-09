import { describe, expect, test } from "bun:test";
import { createKernelHost } from "@morse/core/kernel";
import { createMorseAgent } from "./agent";
import { toCoreTransport, type SessionEvent } from "./endpoint";
import {
  createEndpoint,
  embedHost,
  localHost,
  serverHost,
  type ServerHostDeps,
} from "./hosts";
import { openSession } from "./session";

async function waitFor(
  seen: readonly SessionEvent[],
  count: number,
  attempt = 0,
): Promise<SessionEvent[]> {
  if (seen.length >= count) return [...seen];
  if (attempt >= 200) {
    throw new Error(
      `timed out waiting for ${count} events, saw ${seen.length}`,
    );
  }
  await new Promise((resolve) => setTimeout(resolve, 5));
  return waitFor(seen, count, attempt + 1);
}

describe("transport mapping", () => {
  test("SDK transport kinds map to core transport names", () => {
    expect(toCoreTransport("embed")).toBe("embed");
    expect(toCoreTransport("local")).toBe("socket");
    expect(toCoreTransport("server")).toBe("http-sse");
  });
});

describe("embedHost on the real kernel host", () => {
  test("createMorseAgent, openSession, send, events, and close run against the kernel", async () => {
    const turns: { sessionId: string; text: string }[] = [];
    const agent = createMorseAgent({
      createEndpoint: embedHost({
        runTurn: async (input) => {
          turns.push({ sessionId: input.sessionId, text: input.text });
        },
        createSessionId: () => "sdk-session-1",
        now: () => "2026-12-09T00:00:00.000Z",
      }),
      tools: [{ name: "read" }],
    });

    const session = await openSession(agent, {
      cwd: "/workspace",
      grants: ["session:write"],
    });
    expect(session.sessionId).toBe("sdk-session-1");

    const received: SessionEvent[] = [];
    const unsubscribe = session.events((event) => {
      received.push(event);
    });

    await session.send("summarize the README");
    expect(turns).toEqual([
      { sessionId: "sdk-session-1", text: "summarize the README" },
    ]);

    const delivered = await waitFor(received, 2);
    expect(delivered.map((event) => event.type)).toContain("turn.accepted");
    expect(delivered.map((event) => event.type)).toContain("turn.completed");

    unsubscribe();
    await session.close();
  });

  test("factory reuse returns the same endpoint", async () => {
    const factory = embedHost({
      runTurn: async () => {},
      now: () => "2026-12-09T00:00:00.000Z",
    });

    const first = await factory();
    const second = await factory();

    expect(second).toBe(first);
    expect(first.info.transport).toBe("embed");
  });
});

describe("localHost over a real socket", () => {
  test("createMorseAgent, openSession, send, events, and close run over a loopback socket", async () => {
    const turns: { sessionId: string; text: string }[] = [];
    const factory = localHost({
      runTurn: async (input) => {
        turns.push({ sessionId: input.sessionId, text: input.text });
      },
      createSessionId: () => "sdk-local-1",
      now: () => "2026-12-09T00:00:00.000Z",
    });

    try {
      const handle = await factory.start();
      expect(handle.hostname).toBe("127.0.0.1");
      expect(handle.port).toBeGreaterThan(0);

      const agent = createMorseAgent({
        createEndpoint: factory,
        tools: [{ name: "read" }],
      });

      const session = await openSession(agent, {
        cwd: "/workspace",
        grants: ["session:write"],
      });
      expect(session.sessionId).toBe("sdk-local-1");

      const received: SessionEvent[] = [];
      const unsubscribe = session.events((event) => {
        received.push(event);
      });

      await session.send("summarize over a socket");
      expect(turns).toEqual([
        { sessionId: "sdk-local-1", text: "summarize over a socket" },
      ]);

      const first = await factory();
      expect(first).toBe(handle.endpoint);
      expect(first.info.transport).toBe("socket");

      const delivered = await waitFor(received, 2);
      expect(delivered.map((event) => event.type)).toContain("turn.accepted");
      expect(delivered.map((event) => event.type)).toContain("turn.completed");

      unsubscribe();
      await session.close();
    } finally {
      await factory.stop();
      await factory.stop();
    }
  });
});

describe("serverHost over the client http endpoint", () => {
  test("serverHost requires baseUrl at construction", () => {
    expect(() => serverHost({ baseUrl: "" })).toThrow(TypeError);
    expect(() => serverHost({} as ServerHostDeps)).toThrow(TypeError);
  });

  test("factory reuses one http-sse endpoint", async () => {
    const factory = serverHost({
      baseUrl: "http://server.test",
      token: "test-token",
    });
    const first = await factory();
    const second = await factory();
    expect(second).toBe(first);
    expect(first.info.transport).toBe("http-sse");
  });

  test("createEndpoint delegates server to a host http-sse factory", () => {
    const fake = {
      info: { transport: "http-sse" as const, protocolVersion: "1.0.0" },
      request: async () => ({ jsonrpc: "2.0" as const, id: 1, result: {} }),
      subscribe: () => () => undefined,
    };
    const host = createKernelHost({
      runTurn: async () => {},
      createHttpSseEndpoint: () => fake,
    });
    expect(createEndpoint(host, "server")).toBe(fake);
  });

  test("openSession, send, events, and close run over injected fetch", async () => {
    const encoder = new TextEncoder();
    const runFrames = [
      `: morse-events/1 connected\n\n`,
      `id: 1\ndata: ${JSON.stringify({ type: "run_start" })}\n\n`,
      `id: 2\ndata: ${JSON.stringify({ type: "assistant_text_delta", text: "hi" })}\n\n`,
      `id: 3\ndata: ${JSON.stringify({ type: "run_complete", stopReason: "end_turn" })}\n\n`,
    ];
    const calls: { method: string; url: string; auth: string | undefined }[] =
      [];
    const fetchFn = (async (
      input: string | URL | Request,
      init?: RequestInit,
    ) => {
      const url = String(input);
      const method = init?.method ?? "GET";
      calls.push({
        method,
        url,
        auth: (init?.headers as Record<string, string> | undefined)?.[
          "authorization"
        ],
      });
      if (url.endsWith("/sessions") && method === "POST") {
        return Response.json({ id: "remote-1", cwd: "/workspace" });
      }
      if (url.includes("/runs")) {
        const stream = new ReadableStream<Uint8Array>({
          start(controller) {
            for (const frame of runFrames) {
              controller.enqueue(encoder.encode(frame));
            }
            controller.close();
          },
        });
        return new Response(stream, {
          headers: { "content-type": "text/event-stream" },
        });
      }
      if (url.includes("/events")) {
        return new Response(new ReadableStream<Uint8Array>({ start() {} }), {
          headers: { "content-type": "text/event-stream" },
        });
      }
      if (url.endsWith("/sessions/remote-1") && method === "DELETE") {
        return new Response(null, { status: 204 });
      }
      return new Response("nope", { status: 404 });
    }) as unknown as typeof fetch; // typed-ok: test fake narrows fetch to the routes used here

    const agent = createMorseAgent({
      createEndpoint: serverHost({
        baseUrl: "http://server.test",
        token: "test-token",
        fetchFn,
      }),
      tools: [{ name: "read" }],
    });
    const session = await openSession(agent, {
      cwd: "/workspace",
      grants: ["session:write"],
    });
    expect(session.sessionId).toBe("remote-1");

    const received: SessionEvent[] = [];
    const unsubscribe = session.events((event) => {
      received.push(event);
    });
    await session.send("summarize remotely");
    const delivered = await waitFor(received, 3);
    expect(delivered.map((event) => event.type)).toEqual([
      "turn.started",
      "message.delta",
      "turn.finished",
    ]);
    unsubscribe();

    await session.close();
    expect(
      calls.some(
        (call) =>
          call.method === "DELETE" &&
          call.url.endsWith("/sessions/remote-1") &&
          call.auth === "Bearer test-token",
      ),
    ).toBe(true);
    expect(calls.every((call) => call.auth === "Bearer test-token")).toBe(true);
  });
});
