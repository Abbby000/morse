import { describe, expect, test } from "bun:test";
import { createApprovalResponder } from "./approval-responder";
import { createLocalBackend } from "./local-backend";
import {
  createSessionHandler,
  type SessionKernelLike,
} from "./session-handler";
import {
  PROTOCOL_VERSION,
  isSessionEvent,
  type SessionEvent,
  type SessionResponse,
} from "@morse/protocol";
import {
  attachSessionTransport,
  encodeRequestFrame,
  encodeResponseFrame,
  HANDSHAKE_METHOD,
  type ByteStreamPeer,
} from "./transport-socket";

function fakeKernel(): {
  kernel: SessionKernelLike;
  turns: { sessionId: string; text: string }[];
} {
  const turns: { sessionId: string; text: string }[] = [];
  const ids = new Set<string>();
  return {
    turns,
    kernel: {
      sessionIds: () => [...ids],
      start: async ({ sessionId }) => {
        ids.add(sessionId);
      },
      runTurn: async (input) => {
        turns.push(input);
      },
    },
  };
}

function makeHandler() {
  const fake = fakeKernel();
  const handler = createSessionHandler({
    backend: createLocalBackend(),
    kernel: fake.kernel,
    now: () => "2026-12-09T00:00:00.000Z",
  });
  return { handler, turns: fake.turns };
}

/** In-memory duplex pair. Each end's write delivers to the other's listeners. */
function createDuplexPair(): [ByteStreamPeer, ByteStreamPeer] {
  const aListeners = new Set<(chunk: string | Uint8Array) => void>();
  const bListeners = new Set<(chunk: string | Uint8Array) => void>();
  const deliver = (
    listeners: Set<(chunk: string | Uint8Array) => void>,
    chunk: string | Uint8Array,
  ) => {
    for (const cb of [...listeners]) cb(chunk);
  };
  const a: ByteStreamPeer = {
    write: (chunk) => deliver(bListeners, chunk),
    onData: (cb) => {
      aListeners.add(cb);
      return () => {
        aListeners.delete(cb);
      };
    },
  };
  const b: ByteStreamPeer = {
    write: (chunk) => deliver(aListeners, chunk),
    onData: (cb) => {
      bListeners.add(cb);
      return () => {
        bListeners.delete(cb);
      };
    },
  };
  return [a, b];
}

const toText = (chunk: string | Uint8Array): string =>
  typeof chunk === "string" ? chunk : new TextDecoder().decode(chunk);

/** Client side of the pair: demuxes response lines from event lines. */
function createClient(peer: ByteStreamPeer) {
  let buffer = "";
  const responses: SessionResponse[] = [];
  const events: SessionEvent[] = [];
  peer.onData((chunk) => {
    buffer += toText(chunk);
    const lines = buffer.split("\n");
    buffer = lines.pop() ?? "";
    for (const line of lines) {
      if (line.trim() === "") continue;
      const parsed: unknown = JSON.parse(line);
      if (
        typeof parsed === "object" &&
        parsed !== null &&
        "jsonrpc" in parsed
      ) {
        responses.push(parsed as SessionResponse);
      } else if (isSessionEvent(parsed)) {
        events.push(parsed);
      }
    }
  });

  const waitFor = async (done: () => boolean, what: string): Promise<void> => {
    const deadline = Date.now() + 3000;
    while (!done()) {
      if (Date.now() > deadline)
        throw new Error(`timed out waiting for ${what}`);
      await new Promise((resolve) => setTimeout(resolve, 1));
    }
  };

  return {
    responses,
    events,
    write: (chunk: string | Uint8Array) => peer.write(chunk),
    waitForResponse: (id: string | number) =>
      waitFor(
        () => responses.some((r) => r.id === id),
        `response ${String(id)}`,
      ),
    waitForEvents: (count: number) =>
      waitFor(() => events.length >= count, `${count} events`),
    response: (id: string | number) => responses.find((r) => r.id === id),
  };
}

const profile = {
  protocolVersion: PROTOCOL_VERSION,
  approve: "sync" as const,
  policyCeiling: "apply" as const,
};

const handshakeFrame = (id: string | number): string =>
  encodeRequestFrame({
    jsonrpc: "2.0",
    method: HANDSHAKE_METHOD,
    params: profile,
    id,
  });

describe("session transport over a byte stream", () => {
  test("byte-by-byte handshake, session.create and turn.submit round-trip with events", async () => {
    const { handler, turns } = makeHandler();
    const [clientEnd, serverEnd] = createDuplexPair();
    const transport = attachSessionTransport(handler, serverEnd);
    const client = createClient(clientEnd);
    try {
      for (const ch of handshakeFrame("hs")) client.write(ch);
      await client.waitForResponse("hs");
      expect(client.response("hs")?.error).toBeUndefined();
      expect(client.response("hs")?.result).toMatchObject({ accepted: true });

      const create = encodeRequestFrame({
        jsonrpc: "2.0",
        method: "session.create",
        params: { sessionId: "s1" },
        id: 1,
      });
      const cut = Math.floor(create.length / 2);
      client.write(create.slice(0, cut));
      client.write(create.slice(cut));
      await client.waitForResponse(1);
      expect(client.response(1)?.result).toMatchObject({ sessionId: "s1" });

      client.write(
        encodeRequestFrame({
          jsonrpc: "2.0",
          method: "turn.submit",
          params: { sessionId: "s1", text: "hello" },
          id: 2,
        }),
      );
      await client.waitForResponse(2);
      expect(client.response(2)?.error).toBeUndefined();
      expect(client.response(2)?.result).toMatchObject({ sessionId: "s1" });
      expect(turns).toEqual([{ sessionId: "s1", text: "hello" }]);

      await client.waitForEvents(3);
      expect(client.events.map((e) => e.type)).toEqual([
        "session.created",
        "turn.accepted",
        "turn.completed",
      ]);
      expect(client.events.map((e) => e.seq)).toEqual([1, 2, 3]);
    } finally {
      transport.close();
    }
  });

  test("multiple lines in one chunk and Uint8Array splits decode", async () => {
    const { handler } = makeHandler();
    const [clientEnd, serverEnd] = createDuplexPair();
    const transport = attachSessionTransport(handler, serverEnd);
    const client = createClient(clientEnd);
    try {
      const both =
        handshakeFrame("hs") +
        encodeRequestFrame({
          jsonrpc: "2.0",
          method: "session.create",
          params: { sessionId: "s1" },
          id: 1,
        });
      client.write(both);
      await client.waitForResponse(1);
      expect(client.response("hs")?.result).toMatchObject({ accepted: true });
      expect(client.response(1)?.result).toMatchObject({ sessionId: "s1" });

      const bytes = new TextEncoder().encode(
        encodeRequestFrame({
          jsonrpc: "2.0",
          method: "turn.submit",
          params: { sessionId: "s1", text: "bytes" },
          id: 2,
        }),
      );
      client.write(bytes.slice(0, 9));
      client.write(bytes.slice(9));
      await client.waitForResponse(2);
      expect(client.response(2)?.error).toBeUndefined();
    } finally {
      transport.close();
    }
  });

  test("malformed and invalid lines yield typed errors; later valid lines still dispatch", async () => {
    const { handler } = makeHandler();
    const [clientEnd, serverEnd] = createDuplexPair();
    const transport = attachSessionTransport(handler, serverEnd);
    const client = createClient(clientEnd);
    try {
      client.write("{not json}\n");
      client.write(`${JSON.stringify({ jsonrpc: "2.0", id: 7 })}\n`);
      await client.waitForResponse(7);

      const parseError = client.responses.find((r) => r.id === null);
      expect(parseError?.error?.code).toBe(-32700);
      expect(parseError?.error?.data).toMatchObject({ kind: "parse_error" });
      expect(client.response(7)?.error?.code).toBe(-32600);

      client.write(
        encodeRequestFrame({
          jsonrpc: "2.0",
          method: "session.create",
          params: { sessionId: "s1" },
          id: 8,
        }),
      );
      await client.waitForResponse(8);
      expect(client.response(8)?.error).toBeUndefined();
      expect(client.response(8)?.result).toMatchObject({ sessionId: "s1" });
    } finally {
      transport.close();
    }
  });

  test("an incompatible handshake profile is a typed error response", async () => {
    const { handler } = makeHandler();
    const [clientEnd, serverEnd] = createDuplexPair();
    const transport = attachSessionTransport(handler, serverEnd);
    const client = createClient(clientEnd);
    try {
      client.write(
        encodeRequestFrame({
          jsonrpc: "2.0",
          method: HANDSHAKE_METHOD,
          params: { ...profile, protocolVersion: "99.0.0" },
          id: "hs",
        }),
      );
      await client.waitForResponse("hs");
      expect(client.response("hs")?.error?.code).toBe(-32001);
      expect(client.response("hs")?.error?.data).toMatchObject({
        kind: "handshake_rejected",
      });
    } finally {
      transport.close();
    }
  });

  test("reconnect replays only events after lastSeq", async () => {
    const { handler } = makeHandler();
    const [clientEnd1, serverEnd1] = createDuplexPair();
    const transport1 = attachSessionTransport(handler, serverEnd1);
    const client1 = createClient(clientEnd1);
    try {
      client1.write(handshakeFrame("hs"));
      client1.write(
        encodeRequestFrame({
          jsonrpc: "2.0",
          method: "session.create",
          params: { sessionId: "s1" },
          id: 1,
        }),
      );
      client1.write(
        encodeRequestFrame({
          jsonrpc: "2.0",
          method: "turn.submit",
          params: { sessionId: "s1", text: "one" },
          id: 2,
        }),
      );
      await client1.waitForEvents(3);
      expect(client1.events.map((e) => e.seq)).toEqual([1, 2, 3]);
    } finally {
      transport1.close();
    }

    // Events 4 and 5 happen while no transport is attached.
    const direct = await handler.dispatch({
      jsonrpc: "2.0",
      method: "turn.submit",
      params: { sessionId: "s1", text: "two" },
      id: 99,
    });
    expect(direct.error).toBeUndefined();

    const [clientEnd2, serverEnd2] = createDuplexPair();
    const transport2 = attachSessionTransport(handler, serverEnd2, {
      replayFromSeq: 3,
    });
    const client2 = createClient(clientEnd2);
    try {
      await client2.waitForEvents(2);
      expect(client2.events.map((e) => e.seq)).toEqual([4, 5]);
      expect(client2.events.map((e) => e.type)).toEqual([
        "turn.accepted",
        "turn.completed",
      ]);
      await new Promise((resolve) => setTimeout(resolve, 25));
      expect(client2.events).toHaveLength(2);
    } finally {
      transport2.close();
    }
  });

  test("approval.respond answers an in-flight turn without queueing behind it", async () => {
    const responder = createApprovalResponder();
    let waiting = false;
    let approved: boolean | undefined;
    const ids = new Set<string>();
    const handler = createSessionHandler({
      backend: createLocalBackend(),
      approvalResponder: responder,
      kernel: {
        sessionIds: () => [...ids],
        start: async ({ sessionId }) => {
          ids.add(sessionId);
        },
        runTurn: async () => {
          waiting = true;
          approved = await responder.waitForApproval({
            id: "a1",
            sessionId: "s1",
          });
        },
      },
      now: () => "2026-12-09T00:00:00.000Z",
    });
    const [clientEnd, serverEnd] = createDuplexPair();
    const transport = attachSessionTransport(handler, serverEnd);
    const client = createClient(clientEnd);
    try {
      client.write(
        encodeRequestFrame({
          jsonrpc: "2.0",
          method: "session.create",
          params: { sessionId: "s1" },
          id: 1,
        }),
      );
      await client.waitForResponse(1);
      client.write(
        encodeRequestFrame({
          jsonrpc: "2.0",
          method: "turn.submit",
          params: { sessionId: "s1", text: "hi" },
          id: 2,
        }),
      );
      const deadline = Date.now() + 3000;
      while (!waiting) {
        if (Date.now() > deadline) throw new Error("turn never waited");
        await new Promise((resolve) => setTimeout(resolve, 1));
      }
      client.write(
        encodeRequestFrame({
          jsonrpc: "2.0",
          method: "approval.respond",
          params: { sessionId: "s1", approvalId: "a1", approved: true },
          id: 3,
        }),
      );
      await client.waitForResponse(3);
      await client.waitForResponse(2);
      expect(approved).toBe(true);
      expect(client.response(2)?.error).toBeUndefined();
    } finally {
      transport.close();
    }
  });

  test("request and response frames are single newline-terminated lines", () => {
    const request = encodeRequestFrame({
      jsonrpc: "2.0",
      method: "session.list",
      id: 1,
    });
    expect(request.endsWith("\n")).toBe(true);
    expect(JSON.parse(request.slice(0, -1))).toEqual({
      jsonrpc: "2.0",
      method: "session.list",
      id: 1,
    });

    const response = encodeResponseFrame({ jsonrpc: "2.0", id: 1, result: {} });
    expect(response.endsWith("\n")).toBe(true);
    expect(JSON.parse(response.slice(0, -1))).toEqual({
      jsonrpc: "2.0",
      id: 1,
      result: {},
    });
  });
});
