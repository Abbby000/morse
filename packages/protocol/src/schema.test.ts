import { describe, expect, test } from "bun:test";
import { validateEnvelope, validateEvent } from "./schema";

const valid = {
  jsonrpc: "2.0",
  method: "turn.submit",
  params: { text: "hello" },
  id: 1,
};

describe("boundary schema validation", () => {
  test("accepts a well-formed request", () => {
    expect(validateEnvelope(valid)).toEqual({ ok: true });
  });

  test("rejects a wrong jsonrpc version", () => {
    const result = validateEnvelope({ ...valid, jsonrpc: "1.0" });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.code).toBe(-32600);
  });

  test("rejects a missing method", () => {
    const { method: _ignored, ...missing } = valid;
    expect(validateEnvelope(missing).ok).toBe(false);
  });

  test("rejects an unknown method", () => {
    expect(validateEnvelope({ ...valid, method: "turn.unknown" }).ok).toBe(
      false,
    );
  });

  test("rejects a non-object envelope", () => {
    expect(validateEnvelope("not an object").ok).toBe(false);
  });

  test("accepts a string itemId and a missing itemId", () => {
    expect(
      validateEvent({
        seq: 1,
        sessionId: "s1",
        itemId: "item-1",
        ts: "t",
        type: "tool.call",
      }).ok,
    ).toBe(true);
    expect(
      validateEvent({ seq: 1, sessionId: "s1", ts: "t", type: "turn.accepted" })
        .ok,
    ).toBe(true);
  });

  test("rejects an event with a non-string itemId", () => {
    expect(
      validateEvent({
        seq: 1,
        sessionId: "s1",
        itemId: 42,
        ts: "t",
        type: "tool.call",
      }).ok,
    ).toBe(false);
  });

  test("rejects an event missing seq, sessionId or ts", () => {
    expect(
      validateEvent({ seq: 1, sessionId: "s1", ts: "t", type: "turn.accepted" })
        .ok,
    ).toBe(true);
    expect(
      validateEvent({ sessionId: "s1", ts: "t", type: "turn.accepted" }).ok,
    ).toBe(false);
  });
});
