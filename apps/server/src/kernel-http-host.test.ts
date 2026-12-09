import { describe, expect, test } from "bun:test";
import { createHttpEndpoint, type SessionEvent } from "@morse/client";
import { createMorseAgent, openSession, serverHost } from "@morse/sdk";
import { startKernelHttpHost } from "./kernel-http-host";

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

describe("kernel http host starter", () => {
  test("client http endpoint drives create, turn, SSE events, and close over real HTTP", async () => {
    const turns: { sessionId: string; text: string }[] = [];
    const handle = await startKernelHttpHost({
      runTurn: async (input) => {
        turns.push({ sessionId: input.sessionId, text: input.text });
      },
      createSessionId: () => "http-session-1",
      token: "test-token",
    });
    try {
      expect(handle.hostname).toBe("127.0.0.1");
      expect(handle.port).toBeGreaterThan(0);
      expect(handle.baseUrl).toBe(`http://127.0.0.1:${handle.port}`);

      const endpoint = createHttpEndpoint({
        baseUrl: handle.baseUrl,
        getToken: () => "test-token",
      });
      const created = await endpoint.request({
        jsonrpc: "2.0",
        method: "session.create",
        id: 1,
        params: { cwd: "/workspace" },
      });
      expect(created.error).toBeUndefined();
      expect(endpoint.sessionId).toBe("http-session-1");

      const received: SessionEvent[] = [];
      const unsubscribe = endpoint.subscribe(0, (event) => {
        received.push(event);
      });
      const submitted = await endpoint.request({
        jsonrpc: "2.0",
        method: "turn.submit",
        id: 2,
        params: { sessionId: "http-session-1", text: "hello over http" },
      });
      unsubscribe();
      endpoint.close();
      expect(submitted.error).toBeUndefined();
      expect(turns).toEqual([
        { sessionId: "http-session-1", text: "hello over http" },
      ]);

      const types = received.map((event) => event.type);
      expect(types).toContain("turn.accepted");
      expect(types).toContain("turn.completed");

      const closed = await handle.endpoint.request({
        jsonrpc: "2.0",
        method: "session.close",
        id: 3,
        params: { sessionId: "http-session-1" },
      });
      expect(closed.error).toBeUndefined();
      const afterClose = await fetch(
        `${handle.baseUrl}/sessions/http-session-1`,
        { headers: { authorization: "Bearer test-token" } },
      );
      expect(afterClose.status).toBe(404);
    } finally {
      await handle.stop();
      await handle.stop();
    }
  });

  test("starter endpoint drives create, subscribe, submit, and close", async () => {
    const turns: { sessionId: string; text: string }[] = [];
    const handle = await startKernelHttpHost({
      runTurn: async (input) => {
        turns.push({ sessionId: input.sessionId, text: input.text });
      },
      createSessionId: () => "starter-session-1",
    });
    try {
      const endpoint = handle.endpoint;
      expect(endpoint.info.transport).toBe("http-sse");

      const created = await endpoint.request({
        jsonrpc: "2.0",
        method: "session.create",
        id: 1,
        params: { cwd: "/workspace" },
      });
      expect(created.error).toBeUndefined();
      expect(endpoint.sessionId).toBe("starter-session-1");

      const received: SessionEvent[] = [];
      const unsubscribe = endpoint.subscribe(0, (event) => {
        received.push(event);
      });
      const submitted = await endpoint.request({
        jsonrpc: "2.0",
        method: "turn.submit",
        id: 2,
        params: {
          sessionId: "starter-session-1",
          text: "via starter endpoint",
        },
      });
      const delivered = await waitFor(received, 3);
      unsubscribe();
      expect(submitted.error).toBeUndefined();
      expect(delivered.map((event) => event.type)).toEqual([
        "session.created",
        "turn.accepted",
        "turn.completed",
      ]);
      expect(turns).toEqual([
        { sessionId: "starter-session-1", text: "via starter endpoint" },
      ]);

      const closed = await endpoint.request({
        jsonrpc: "2.0",
        method: "session.close",
        id: 3,
        params: { sessionId: "starter-session-1" },
      });
      expect(closed.error).toBeUndefined();
    } finally {
      await handle.stop();
    }
  });

  test("a wrong bearer token is rejected when a token is set", async () => {
    const handle = await startKernelHttpHost({
      runTurn: async () => {},
      token: "right-token",
    });
    try {
      const rejected = await fetch(`${handle.baseUrl}/sessions`, {
        method: "POST",
        headers: {
          authorization: "Bearer wrong-token",
          "content-type": "application/json",
        },
        body: JSON.stringify({}),
      });
      expect(rejected.status).toBe(401);

      const endpoint = createHttpEndpoint({
        baseUrl: handle.baseUrl,
        getToken: () => "wrong-token",
      });
      const created = await endpoint.request({
        jsonrpc: "2.0",
        method: "session.create",
        id: 1,
        params: {},
      });
      endpoint.close();
      expect(created.error?.code).toBe(-32001);
    } finally {
      await handle.stop();
    }
  });

  test("SDK serverHost runs a full session over the starter over real HTTP", async () => {
    const turns: { sessionId: string; text: string }[] = [];
    const handle = await startKernelHttpHost({
      runTurn: async (input) => {
        turns.push({ sessionId: input.sessionId, text: input.text });
      },
      createSessionId: () => "sdk-http-session-1",
      token: "sdk-token",
    });
    try {
      const agent = createMorseAgent({
        createEndpoint: serverHost({
          baseUrl: handle.baseUrl,
          token: "sdk-token",
        }),
        tools: [{ name: "read" }],
      });
      const session = await openSession(agent, {
        cwd: "/workspace",
        grants: ["session:write"],
      });
      expect(session.sessionId).toBe("sdk-http-session-1");

      const received: SessionEvent[] = [];
      const unsubscribe = session.events((event) => {
        received.push(event);
      });
      await session.send("summarize over http");
      expect(turns).toEqual([
        { sessionId: "sdk-http-session-1", text: "summarize over http" },
      ]);

      const delivered = await waitFor(received, 2);
      const types = delivered.map((event) => event.type);
      expect(types).toContain("turn.accepted");
      expect(types).toContain("turn.completed");

      unsubscribe();
      await session.close();

      const afterClose = await fetch(
        `${handle.baseUrl}/sessions/sdk-http-session-1`,
        { headers: { authorization: "Bearer sdk-token" } },
      );
      expect(afterClose.status).toBe(404);
    } finally {
      await handle.stop();
      await handle.stop();
    }
  });
});
