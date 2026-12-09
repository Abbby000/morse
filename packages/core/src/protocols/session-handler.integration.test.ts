import { describe, expect, test } from "bun:test";
import { createKernelProcess } from "../kernel/process";
import { createLocalBackend } from "./local-backend";
import { createSessionHandler } from "./session-handler";
import {
  PROTOCOL_VERSION,
  type SessionEvent,
  type SessionRequest,
} from "@morse/protocol";

/**
 * Wave-1 exit proof (Temp/100x/08): a fake client drives a real kernel
 * through the protocol. Real KernelProcess + real local backend sit behind
 * the P2 handler; only the agent boundary (runTurn) is recorded, not faked
 * at the handler level.
 */
const req = (
  method: SessionRequest["method"],
  params?: Record<string, unknown>,
  id: string | number = 1,
): SessionRequest => ({ jsonrpc: "2.0", method, params, id });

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

function makeRealStack() {
  const turns: { sessionId: string; text: string }[] = [];
  const kernel = createKernelProcess({
    runTurn: async (input) => {
      turns.push({ sessionId: input.sessionId, text: input.text });
    },
  });
  const handler = createSessionHandler({
    backend: createLocalBackend(),
    kernel,
    createSessionId: () => "generated-1",
    now: () => "2026-12-09T00:00:00.000Z",
  });
  return { handler, kernel, turns };
}

describe("wave-1 exit: fake client drives a real kernel through the protocol", () => {
  test("handshake, create, submit, replay, and reattach by seq", async () => {
    const { handler, kernel, turns } = makeRealStack();

    const accepted = handler.handshake({
      protocolVersion: PROTOCOL_VERSION,
      approve: "sync",
      policyCeiling: "apply",
    });
    expect(accepted.accepted).toBe(true);

    const created = await handler.dispatch(
      req("session.create", { sessionId: "s1" }),
    );
    expect(created.error).toBeUndefined();
    expect(kernel.sessionIds()).toEqual(["s1"]);

    const submitted = await handler.dispatch(
      req("turn.submit", { sessionId: "s1", text: "hello kernel" }, 2),
    );
    expect(submitted.error).toBeUndefined();
    expect(turns).toEqual([{ sessionId: "s1", text: "hello kernel" }]);

    const firstRead = await take(handler.eventsFrom(0), 3);
    expect(firstRead.map((e) => e.type)).toEqual([
      "session.created",
      "turn.accepted",
      "turn.completed",
    ]);
    expect(firstRead.map((e) => e.seq)).toEqual([1, 2, 3]);

    // Client B reattaches by seq after a second turn: it must receive only
    // the events it missed (seq > 3), in order, with real seqs.
    await handler.dispatch(
      req("turn.submit", { sessionId: "s1", text: "again" }, 3),
    );
    const reattached = await take(handler.eventsFrom(3), 2);
    expect(reattached.map((e) => e.type)).toEqual([
      "turn.accepted",
      "turn.completed",
    ]);
    expect(reattached.map((e) => e.seq)).toEqual([4, 5]);
    expect(turns).toEqual([
      { sessionId: "s1", text: "hello kernel" },
      { sessionId: "s1", text: "again" },
    ]);

    const resumed = await handler.dispatch(
      req("session.resume", { sessionId: "s1" }, 4),
    );
    expect(resumed.error).toBeUndefined();

    await kernel.stop();
    expect(kernel.sessionIds()).toEqual([]);
  });

  test("a throwing agent boundary surfaces as turn.failed, not a crash", async () => {
    const kernel = createKernelProcess({
      runTurn: async () => {
        throw new Error("agent exploded");
      },
    });
    const handler = createSessionHandler({
      backend: createLocalBackend(),
      kernel,
      now: () => "2026-12-09T00:00:00.000Z",
    });

    await handler.dispatch(req("session.create", { sessionId: "s1" }));
    const submitted = await handler.dispatch(
      req("turn.submit", { sessionId: "s1", text: "boom" }, 2),
    );
    expect(submitted.error).toBeDefined();

    const seen = await take(handler.eventsFrom(0), 3);
    expect(seen.map((e) => e.type)).toEqual([
      "session.created",
      "turn.accepted",
      "turn.failed",
    ]);
    expect(seen.map((e) => e.seq)).toEqual([1, 2, 3]);
  });
});
