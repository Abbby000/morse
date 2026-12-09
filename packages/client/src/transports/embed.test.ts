import { describe, expect, test } from "bun:test";
import type { SessionRequest, SessionResponse } from "@morse/protocol";
import type { SessionEvent } from "../contract";
import { createEmbedEndpoint, type EmbedHandler } from "./embed";

function fakeHandler(events: readonly SessionEvent[]): {
  handler: EmbedHandler;
  received: SessionRequest[];
  emit(event: SessionEvent): void;
  listenerCount(): number;
} {
  const received: SessionRequest[] = [];
  const listeners = new Set<(event: SessionEvent) => void>();
  return {
    received,
    emit(event: SessionEvent): void {
      for (const listener of listeners) listener(event);
    },
    listenerCount(): number {
      return listeners.size;
    },
    handler: {
      request(request: SessionRequest): Promise<SessionResponse> {
        received.push(request);
        return Promise.resolve({
          jsonrpc: "2.0",
          id: request.id ?? null,
          result: { ok: true },
        });
      },
      subscribe(fromSeq, onEvent) {
        for (const event of events) {
          if (event.seq > fromSeq) onEvent(event);
        }
        listeners.add(onEvent);
        return () => {
          listeners.delete(onEvent);
        };
      },
    },
  };
}

describe("embed transport", () => {
  test("request round-trip forwards the request unchanged", async () => {
    const fake = fakeHandler([]);
    const endpoint = createEmbedEndpoint(fake.handler);
    const request: SessionRequest = {
      jsonrpc: "2.0",
      method: "session.create",
      id: 7,
      params: { cwd: "/tmp" },
    };

    const response = await endpoint.request(request);

    expect(fake.received).toEqual([request]);
    expect(response).toEqual({
      jsonrpc: "2.0",
      id: 7,
      result: { ok: true },
    });
    expect(endpoint.info.transport).toBe("embed");
  });

  test("subscribe replays after fromSeq and unsubscribe stops delivery", () => {
    const replayed: SessionEvent[] = [
      {
        seq: 1,
        sessionId: "s1",
        ts: "2026-01-01T00:00:01Z",
        type: "message.user",
      },
      {
        seq: 2,
        sessionId: "s1",
        ts: "2026-01-01T00:00:02Z",
        type: "message.delta",
      },
    ];
    const fake = fakeHandler(replayed);
    const endpoint = createEmbedEndpoint(fake.handler);
    const seen: SessionEvent[] = [];

    const unsubscribe = endpoint.subscribe(1, (event) => {
      seen.push(event);
    });
    expect(seen.map((event) => event.seq)).toEqual([2]);

    fake.emit({
      seq: 3,
      sessionId: "s1",
      ts: "2026-01-01T00:00:03Z",
      type: "message.final",
    });
    expect(seen.map((event) => event.seq)).toEqual([2, 3]);

    unsubscribe();
    expect(fake.listenerCount()).toBe(0);
    fake.emit({
      seq: 4,
      sessionId: "s1",
      ts: "2026-01-01T00:00:04Z",
      type: "turn.finished",
    });
    expect(seen.map((event) => event.seq)).toEqual([2, 3]);
  });
});
