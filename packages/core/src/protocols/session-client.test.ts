import { describe, expect, test } from "bun:test";
import { createKernelProcess } from "../kernel/process";
import { createLocalBackend } from "./local-backend";
import { createSessionHandler } from "./session-handler";
import { createSessionClient } from "./session-client";
import { PROTOCOL_VERSION, type SessionEvent } from "@morse/protocol";
import {
  attachSessionTransport,
  type ByteStreamPeer,
} from "./transport-socket";

/** In-memory duplex pair (mirrors transport-socket.test.ts). */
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

function makeStack() {
  const turns: { sessionId: string; text: string }[] = [];
  const kernel = createKernelProcess({
    runTurn: async (input) => {
      turns.push({ sessionId: input.sessionId, text: input.text });
    },
  });
  const handler = createSessionHandler({
    backend: createLocalBackend(),
    kernel,
    now: () => "2026-12-09T00:00:00.000Z",
  });
  const [clientPeer, serverPeer] = createDuplexPair();
  const transport = attachSessionTransport(handler, serverPeer);
  const client = createSessionClient(clientPeer);
  return { client, kernel, turns, transport };
}

async function take(
  stream: AsyncIterable<SessionEvent>,
  count: number,
): Promise<SessionEvent[]> {
  const seen: SessionEvent[] = [];
  for await (const event of stream) {
    seen.push(event);
    if (seen.length >= count) break;
  }
  return seen;
}

describe("createSessionClient over attachSessionTransport", () => {
  test("handshake, create, submit, and demuxed events with real seqs", async () => {
    const { client, kernel, turns, transport } = makeStack();

    const accepted = await client.handshake({
      protocolVersion: PROTOCOL_VERSION,
      approve: "sync",
      policyCeiling: "apply",
    });
    expect(accepted.error).toBeUndefined();
    expect(accepted.result).toMatchObject({ accepted: true });

    const created = await client.dispatch("session.create", {
      sessionId: "s1",
    });
    expect(created.error).toBeUndefined();
    expect(kernel.sessionIds()).toEqual(["s1"]);

    const submitted = await client.dispatch("turn.submit", {
      sessionId: "s1",
      text: "hello client",
    });
    expect(submitted.error).toBeUndefined();
    expect(turns).toEqual([{ sessionId: "s1", text: "hello client" }]);

    const seen = await take(client.events, 3);
    expect(seen.map((e) => e.type)).toEqual([
      "session.created",
      "turn.accepted",
      "turn.completed",
    ]);
    expect(seen.map((e) => e.seq)).toEqual([1, 2, 3]);

    client.close();
    transport.close();
    await kernel.stop();
  });

  test("concurrent dispatches correlate by id", async () => {
    const { client, transport } = makeStack();
    await client.handshake({
      protocolVersion: PROTOCOL_VERSION,
      approve: "sync",
      policyCeiling: "apply",
    });
    const [a, b] = await Promise.all([
      client.dispatch("session.create", { sessionId: "sa" }),
      client.dispatch("session.create", { sessionId: "sb" }),
    ]);
    expect(a.result).toMatchObject({ sessionId: "sa" });
    expect(b.result).toMatchObject({ sessionId: "sb" });
    client.close();
    transport.close();
  });

  test("close rejects a pending dispatch", async () => {
    const { client, transport } = makeStack();
    const pending = client.dispatch("session.list", {});
    client.close();
    await expect(pending).rejects.toThrow("session transport closed");
    transport.close();
  });

  test("handshake after close rejects instead of hanging", async () => {
    const { client, transport } = makeStack();
    client.close();
    await expect(
      client.handshake({
        protocolVersion: PROTOCOL_VERSION,
        approve: "sync",
        policyCeiling: "apply",
      }),
    ).rejects.toThrow("session transport closed");
    transport.close();
  });
});
