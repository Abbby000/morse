import { describe, expect, test } from "bun:test";
import {
  isSessionEvent,
  isSessionMethod,
  PROTOCOL_VERSION,
  SESSION_METHODS,
} from "./session";

describe("Session Protocol types", () => {
  test("the protocol version satisfies SemVer 2.0.0 rules", () => {
    expect(Bun.semver.satisfies(PROTOCOL_VERSION, "^1.0.0")).toBe(true);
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
});
