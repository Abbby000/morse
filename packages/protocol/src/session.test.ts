import { describe, expect, test } from "bun:test";
import { negotiate } from "./handshake";
import {
  isSessionEvent,
  isSessionMethod,
  PROTOCOL_VERSION,
  SESSION_METHODS,
  type SessionEvent,
  type SessionMethod,
  type SessionRequest,
} from "./session";

describe("Session Protocol types", () => {
  test("the protocol version satisfies SemVer 2.0.0 rules", () => {
    expect(
      negotiate({
        protocolVersion: PROTOCOL_VERSION,
        approve: "sync",
        policyCeiling: "apply",
      }).accepted,
    ).toBe(true);
    expect(PROTOCOL_VERSION).toBe("1.0.0");
  });

  test("the commands named in ARCHITECTURE.md 388-396 are present", () => {
    for (const method of [
      "session.create",
      "session.resume",
      "session.fork",
      "session.list",
      "turn.submit",
      "turn.interrupt",
      "approval.respond",
      "mode.set",
      "world.query",
      "ledger.get",
      "checkpoint.restore",
      "capabilities.list",
    ]) {
      expect(SESSION_METHODS as readonly string[]).toContain(method);
      expect(isSessionMethod(method)).toBe(true);
    }
  });

  test("unknown methods and the reserved rpc. prefix are rejected", () => {
    expect(isSessionMethod("turn.unknown")).toBe(false);
    expect(isSessionMethod("rpc.internal")).toBe(false);
    expect(isSessionMethod("")).toBe(false);
  });

  test("an event without seq, sessionId or ts is rejected", () => {
    expect(
      isSessionEvent({
        seq: 1,
        sessionId: "s1",
        ts: "2026-12-03T05:00:00Z",
        type: "turn.accepted",
      }),
    ).toBe(true);
    expect(
      isSessionEvent({
        sessionId: "s1",
        ts: "2026-12-03T05:00:00Z",
        type: "turn.accepted",
      }),
    ).toBe(false);
    expect(
      isSessionEvent({
        seq: 1,
        ts: "2026-12-03T05:00:00Z",
        type: "turn.accepted",
      }),
    ).toBe(false);
    expect(
      isSessionEvent({
        seq: 1,
        sessionId: "s1",
        type: "turn.accepted",
      }),
    ).toBe(false);
  });

  test("a string itemId validates and a missing itemId still validates", () => {
    const withItemId: SessionEvent = {
      seq: 1,
      sessionId: "s1",
      itemId: "item-1",
      ts: "2026-12-03T05:00:00Z",
      type: "tool.call",
    };
    const withoutItemId: SessionEvent = {
      seq: 2,
      sessionId: "s1",
      ts: "2026-12-03T05:00:00Z",
      type: "turn.accepted",
    };
    expect(isSessionEvent(withItemId)).toBe(true);
    expect(isSessionEvent(withoutItemId)).toBe(true);
  });

  test("a non-string itemId is rejected", () => {
    expect(
      isSessionEvent({
        seq: 1,
        sessionId: "s1",
        itemId: 42,
        ts: "2026-12-03T05:00:00Z",
        type: "tool.call",
      }),
    ).toBe(false);
    expect(
      isSessionEvent({
        seq: 1,
        sessionId: "s1",
        itemId: null,
        ts: "2026-12-03T05:00:00Z",
        type: "tool.call",
      }),
    ).toBe(false);
  });

  test("session.close is listed, recognized, and usable in a request", () => {
    expect(SESSION_METHODS as readonly string[]).toContain("session.close");
    expect(isSessionMethod("session.close")).toBe(true);
    const method: SessionMethod = "session.close";
    const request: SessionRequest = {
      jsonrpc: "2.0",
      method,
      params: { sessionId: "s1" },
      id: 1,
    };
    expect(request.method).toBe("session.close");
    expect(request.params?.["sessionId"]).toBe("s1");
  });
});
