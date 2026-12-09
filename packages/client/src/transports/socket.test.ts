import { describe, expect, test } from "bun:test";
import type { SessionRequest, SessionResponse } from "@morse/protocol";
import type { SessionEvent } from "../contract";
import {
  createSocketEndpoint,
  type SocketEndpoint,
  type SocketStream,
} from "./socket";

// In-memory duplex pair. Writing to one end queues the chunk on the
// other end. The server end gets an onDeliver hook so a test acts as
// the peer that answers requests and pushes event frames.
class FakeStream implements SocketStream {
  peer: FakeStream | null = null;
  onDeliver: ((chunk: string) => void) | null = null;
  received: string[] = [];
  private queue: string[] = [];
  private waiters: (() => void)[] = [];
  private ended = false;

  write(chunk: string): void {
    this.received.push(chunk);
    this.peer?.deliver(chunk);
  }

  private deliver(chunk: string): void {
    if (this.ended) return;
    this.queue.push(chunk);
    for (const wake of this.waiters.splice(0)) wake();
    this.onDeliver?.(chunk);
  }

  close(): void {
    this.ended = true;
    this.peer?.end();
    for (const wake of this.waiters.splice(0)) wake();
  }

  private end(): void {
    if (this.ended) return;
    this.ended = true;
    for (const wake of this.waiters.splice(0)) wake();
  }

  async *[Symbol.asyncIterator](): AsyncIterator<string> {
    for (;;) {
      const next = this.queue.shift();
      if (next !== undefined) {
        yield next;
        continue;
      }
      if (this.ended) return;
      await new Promise<void>((resolve) => {
        this.waiters.push(resolve);
      });
    }
  }
}

function eventFrame(event: SessionEvent): string {
  return `${JSON.stringify(event)}\n`;
}

function makeEvent(seq: number): SessionEvent {
  return {
    seq,
    sessionId: "s1",
    ts: `2026-01-01T00:00:0${seq}Z`,
    type: "message.delta",
  };
}

async function waitFor(done: () => boolean): Promise<void> {
  const deadline = Date.now() + 2000;
  while (!done()) {
    if (Date.now() > deadline) throw new Error("timed out waiting");
    await new Promise((resolve) => setTimeout(resolve, 1));
  }
}

type ServerHarness = {
  endpoint: SocketEndpoint;
  server: FakeStream;
  requests: SessionRequest[];
  respond(id: string | number | null, result: unknown): void;
  pushEvent(event: SessionEvent): void;
  pushRaw(chunk: string): void;
};

function makeHarness(): ServerHarness {
  const client = new FakeStream();
  const server = new FakeStream();
  client.peer = server;
  server.peer = client;
  const requests: SessionRequest[] = [];
  let buffer = "";
  server.onDeliver = (chunk) => {
    buffer += chunk;
    const lines = buffer.split("\n");
    buffer = lines.pop() ?? "";
    for (const line of lines) {
      if (line.trim() === "") continue;
      const parsed = JSON.parse(line) as SessionRequest;
      requests.push(parsed);
      const response: SessionResponse = {
        jsonrpc: "2.0",
        id: parsed.id ?? null,
        result: { method: parsed.method },
      };
      server.write(`${JSON.stringify(response)}\n`);
    }
  };
  return {
    endpoint: createSocketEndpoint(() => client),
    server,
    requests,
    respond(id, result) {
      server.write(`${JSON.stringify({ jsonrpc: "2.0", id, result })}\n`);
    },
    pushEvent(event) {
      server.write(eventFrame(event));
    },
    pushRaw(chunk) {
      server.write(chunk);
    },
  };
}

describe("socket transport", () => {
  test("request round-trip correlates concurrent responses by id", async () => {
    const harness = makeHarness();
    const held: SessionRequest[] = [];
    harness.server.onDeliver = (chunk) => {
      for (const line of chunk.split("\n")) {
        if (line.trim() === "") continue;
        held.push(JSON.parse(line) as SessionRequest);
      }
      // Answer the second request first. Correlation by id must still
      // resolve each caller with its own response.
      if (held.length === 2) {
        for (const request of [...held].reverse()) {
          harness.respond(request.id ?? null, {
            method: request.method,
          });
        }
      }
    };

    const [first, second] = await Promise.all([
      harness.endpoint.request({
        jsonrpc: "2.0",
        method: "session.create",
        id: "a",
        params: { sessionId: "s1" },
      }),
      harness.endpoint.request({
        jsonrpc: "2.0",
        method: "session.list",
        id: "b",
      }),
    ]);

    expect(first).toEqual({
      jsonrpc: "2.0",
      id: "a",
      result: { method: "session.create" },
    });
    expect(second).toEqual({
      jsonrpc: "2.0",
      id: "b",
      result: { method: "session.list" },
    });
    expect(harness.endpoint.info.transport).toBe("socket");
    await harness.endpoint.close();
  });

  test("request without an id gets a generated id and resolves", async () => {
    const harness = makeHarness();

    const response = await harness.endpoint.request({
      jsonrpc: "2.0",
      method: "capabilities.list",
    });

    expect(response.result).toEqual({ method: "capabilities.list" });
    expect(typeof response.id).toBe("number");
    expect(harness.requests).toHaveLength(1);
    expect(harness.requests[0]?.id).toBe(response.id);
    await harness.endpoint.close();
  });

  test("subscribe delivers only events after fromSeq", async () => {
    const harness = makeHarness();
    const seen: SessionEvent[] = [];
    const unsubscribe = harness.endpoint.subscribe(1, (event) => {
      seen.push(event);
    });

    harness.pushEvent(makeEvent(1));
    harness.pushEvent(makeEvent(2));
    harness.pushEvent(makeEvent(3));
    await waitFor(() => seen.length === 2);

    expect(seen.map((event) => event.seq)).toEqual([2, 3]);
    unsubscribe();
    await harness.endpoint.close();
  });

  test("duplicate and stale seqs are dropped", async () => {
    const harness = makeHarness();
    const seen: SessionEvent[] = [];
    harness.endpoint.subscribe(0, (event) => {
      seen.push(event);
    });

    harness.pushEvent(makeEvent(2));
    harness.pushEvent(makeEvent(2));
    harness.pushEvent(makeEvent(1));
    harness.pushEvent(makeEvent(3));
    await waitFor(() => seen.length === 2);
    // A short settle window proves the duplicates never landed.
    await new Promise((resolve) => setTimeout(resolve, 10));

    expect(seen.map((event) => event.seq)).toEqual([2, 3]);
    await harness.endpoint.close();
  });

  test("unsubscribe stops delivery", async () => {
    const harness = makeHarness();
    const seen: SessionEvent[] = [];
    const unsubscribe = harness.endpoint.subscribe(0, (event) => {
      seen.push(event);
    });

    harness.pushEvent(makeEvent(1));
    await waitFor(() => seen.length === 1);

    unsubscribe();
    harness.pushEvent(makeEvent(2));
    await new Promise((resolve) => setTimeout(resolve, 10));

    expect(seen.map((event) => event.seq)).toEqual([1]);
    await harness.endpoint.close();
  });

  test("malformed frames are dropped and later frames still land", async () => {
    const harness = makeHarness();
    const seen: SessionEvent[] = [];
    harness.endpoint.subscribe(0, (event) => {
      seen.push(event);
    });

    harness.pushRaw("not json\n");
    harness.pushRaw("42\n");
    harness.pushRaw(`${JSON.stringify({ seq: "x" })}\n`);
    harness.pushRaw(
      `${JSON.stringify({
        seq: 1,
        sessionId: "s1",
        itemId: 42,
        ts: "2026-01-01T00:00:01Z",
        type: "message.delta",
      })}\n`,
    );
    harness.pushRaw(
      `${JSON.stringify({ jsonrpc: "2.0", id: "unknown", result: 1 })}\n`,
    );
    harness.pushEvent(makeEvent(1));
    await waitFor(() => seen.length === 1);

    expect(seen.map((event) => event.seq)).toEqual([1]);
    expect(seen[0]?.itemId).toBeUndefined();

    const response = await harness.endpoint.request({
      jsonrpc: "2.0",
      method: "session.list",
      id: 9,
    });
    expect(response.result).toEqual({ method: "session.list" });
    await harness.endpoint.close();
  });
});
