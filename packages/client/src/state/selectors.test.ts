import { describe, expect, test } from "bun:test";
import type { SessionEvent } from "../contract";
import {
  initialClientState,
  reduceClientState,
  type ClientState,
} from "./reducer";
import { selectItem, selectItems, selectLastSeq } from "./selectors";

function folded(): ClientState {
  const events: SessionEvent[] = [
    {
      seq: 1,
      sessionId: "s1",
      ts: "2026-01-01T00:00:01Z",
      type: "message.user",
      itemId: "m1",
      data: { text: "hi" },
    },
    {
      seq: 2,
      sessionId: "s1",
      ts: "2026-01-01T00:00:02Z",
      type: "message.delta",
      itemId: "a1",
      turnId: "t1",
      data: { text: "Hel" },
    },
  ];
  return events.reduce(reduceClientState, initialClientState());
}

describe("client selectors", () => {
  test("empty state has no items and lastSeq 0", () => {
    const state = initialClientState();
    expect(selectItems(state)).toEqual([]);
    expect(selectLastSeq(state)).toBe(0);
    expect(selectItem(state, "m1")).toBeUndefined();
  });

  test("exposes ordered items and lastSeq", () => {
    const state = folded();
    expect(selectItems(state).map((item) => item.id)).toEqual(["m1", "a1"]);
    expect(selectLastSeq(state)).toBe(2);
  });

  test("selectItem returns the item keyed by itemId", () => {
    const state = folded();
    expect(selectItem(state, "a1")?.text).toBe("Hel");
    expect(selectItem(state, "a1")?.turnId).toBe("t1");
    expect(selectItem(state, "missing")).toBeUndefined();
  });
});
