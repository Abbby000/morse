import { describe, expect, test } from "bun:test";
import type { SessionRequest, SessionResponse } from "@morse/protocol";
import type { SessionEvent } from "../contract";
import {
  createWebSocketEndpoint,
  type WebSocketEndpoint,
  type WebSocketStream,
} from "./ws";

// In-memory duplex pair. Sending from one end delivers one text
// message to the other end. The server end gets an onDeliver hook so
// a test acts as the peer that answers requests and pushes events.
// Messages that arrive before a handler registers are queued, the way
// the socket pair queues chunks before its pump starts.
class FakeStream implements WebSocketStream {
  peer: FakeStream | null = null;
  onDeliver: ((data: string) => void) | null = null;
  received: string[] = [];
  private messageHandlers = new Set<(data: string) => void>();
  private closeHandlers = new Set<() => void>();
  private errorHandlers = new Set<(error: unknown) => void>();
  private queued: string[] = [];
  private ended = false;

  send(data: string): void {
    this.received.push(data);
    this.peer?.deliver(data);
  }

  private deliver(data: string): void {
    if (this.ended) return;
    if (this.messageHandlers.size === 0) {
      this.queued.push(data);
    } else {
      for (const handler of [...this.messageHandlers]) handler(data);
    }
    this.onDeliver?.(data);
  }

  onMessage(handler: (data: string) => void): void {
    this.messageHandlers.add(handler);
    const queued = this.queued.splice(0);
    for (const data of queued) {
      for (const registered of [...this.messageHandlers]) registered(data);
    }
  }

  onClose(handler: () => void): void {
    this.closeHandlers.add(handler);
  }

  onError(handler: (error: unknown) => void): void {
    this.errorHandlers.add(handler);
  }

  emitError(error: unknown): void {
    for (const handler of [...this.errorHandlers]) handler(error);
  }

  close(): void {
    if (this.ended) return;
    this.ended = true;
    this.fireClose();
    this.peer?.notifyClosed();
  }

  private notifyClosed(): void {
    if (this.ended) return;
    this.ended = true;
    this.fireClose();
  }

  private fireClose(): void {
    for (const handler of [...this.closeHandlers]) handler();
  }
}

function makeEvent(seq: number): SessionEvent {
  return {
    seq,
    sessionId: "s1",
    ts: `2026-01-01T00:00:0${seq}Z`,
    type: "message.delta",
  };
}

async function rejectionOf(promise: Promise<unknown>): Promise<string> {
  try {
    await promise;
    return "resolved";
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
}

async function waitFor(done: () => boolean): Promise<void> {
  const deadline = Date.now() + 2000;
  while (!done()) {
    if (Date.now() > deadline) throw new Error("timed out waiting");
    await new Promise((resolve) => setTimeout(resolve, 1));
  }
}

type ServerHarness = {
  endpoint: WebSocketEndpoint;
  server: FakeStream;
  requests: SessionRequest[];
  respond(id: string | number | null, result: unknown): void;
  pushEvent(event: SessionEvent): void;
  pushRaw(data: string): void;
  failStream(error: unknown): void;
};

function makeHarness(): ServerHarness {
  const client = new FakeStream();
  const server = new FakeStream();
  client.peer = server;
  server.peer = client;
  const requests: SessionRequest[] = [];
  server.onDeliver = (data) => {
    const parsed = JSON.parse(data) as SessionRequest;
    requests.push(parsed);
    const response: SessionResponse = {
      jsonrpc: "2.0",
      id: parsed.id ?? null,
      result: { method: parsed.method },
    };
    server.send(JSON.stringify(response));
  };
  return {
    endpoint: createWebSocketEndpoint(() => client),
    server,
    requests,
    respond(id, result) {
      server.send(JSON.stringify({ jsonrpc: "2.0", id, result }));
    },
    pushEvent(event) {
      server.send(JSON.stringify(event));
    },
    pushRaw(data) {
      server.send(data);
    },
    failStream(error) {
      client.emitError(error);
    },
  };
}

describe("websocket transport", () => {
  test("request round-trip correlates concurrent responses by id", async () => {
    const harness = makeHarness();
    const held: SessionRequest[] = [];
    harness.server.onDeliver = (data) => {
      held.push(JSON.parse(data) as SessionRequest);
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
    expect(harness.endpoint.info.transport).toBe("websocket");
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

    harness.pushRaw("not json");
    harness.pushRaw("42");
    harness.pushRaw(JSON.stringify({ seq: "x" }));
    harness.pushRaw(
      JSON.stringify({
        seq: 1,
        sessionId: "s1",
        itemId: 42,
        ts: "2026-01-01T00:00:01Z",
        type: "message.delta",
      }),
    );
    harness.pushRaw(
      '{"seq":1e999,"sessionId":"s1","ts":"2026-01-01T00:00:01Z","type":"message.delta"}',
    );
    harness.pushRaw(
      JSON.stringify({ jsonrpc: "2.0", id: "unknown", result: 1 }),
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

  test("close rejects a pending request and is idempotent", async () => {
    const harness = makeHarness();
    const held: SessionRequest[] = [];
    harness.server.onDeliver = (data) => {
      held.push(JSON.parse(data) as SessionRequest);
    };

    const pending = harness.endpoint.request({
      jsonrpc: "2.0",
      method: "session.list",
      id: "held",
    });
    const settled = rejectionOf(pending);
    await waitFor(() => held.length === 1);

    await harness.endpoint.close();
    expect(await settled).toBe("websocket transport closed");
    await harness.endpoint.close();
  });

  test("stream close rejects a pending request", async () => {
    const harness = makeHarness();
    const held: SessionRequest[] = [];
    harness.server.onDeliver = (data) => {
      held.push(JSON.parse(data) as SessionRequest);
    };

    const pending = harness.endpoint.request({
      jsonrpc: "2.0",
      method: "session.list",
      id: "held",
    });
    const settled = rejectionOf(pending);
    await waitFor(() => held.length === 1);

    harness.server.close();
    expect(await settled).toBe("websocket transport closed");
    await harness.endpoint.close();
  });

  test("stream error rejects a pending request", async () => {
    const harness = makeHarness();
    const held: SessionRequest[] = [];
    harness.server.onDeliver = (data) => {
      held.push(JSON.parse(data) as SessionRequest);
    };

    const pending = harness.endpoint.request({
      jsonrpc: "2.0",
      method: "session.list",
      id: "held",
    });
    const settled = rejectionOf(pending);
    await waitFor(() => held.length === 1);

    harness.failStream(new Error("boom"));
    expect(await settled).toBe("websocket transport closed");
    await harness.endpoint.close();
  });
});
