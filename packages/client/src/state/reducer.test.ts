import { describe, expect, test } from "bun:test";
import type { SessionEvent } from "../contract";
import {
  initialClientState,
  isKnownSessionEventType,
  MAX_CLIENT_ITEMS,
  reduceClientState,
} from "./reducer";
import { selectItems, selectLastSeq } from "./selectors";

function event(
  seq: number,
  type: string,
  extra: Partial<SessionEvent> = {},
): SessionEvent {
  return {
    seq,
    sessionId: "s1",
    ts: `2026-01-01T00:00:0${seq}Z`,
    type,
    ...extra,
  };
}

describe("client reducer", () => {
  test("folds events in seq order and appends delta text", () => {
    let state = initialClientState();
    state = reduceClientState(
      state,
      event(1, "message.user", {
        itemId: "m1",
        data: { text: "hi" },
      }),
    );
    state = reduceClientState(
      state,
      event(2, "message.delta", {
        itemId: "a1",
        data: { text: "Hel" },
      }),
    );
    state = reduceClientState(
      state,
      event(3, "message.delta", {
        itemId: "a1",
        data: { text: "lo" },
      }),
    );

    const items = selectItems(state);
    expect(items.map((item) => item.id)).toEqual(["m1", "a1"]);
    expect(items[1]?.text).toBe("Hello");
    expect(items[1]?.firstSeq).toBe(2);
    expect(items[1]?.seq).toBe(3);
    expect(selectLastSeq(state)).toBe(3);
  });

  test("final message text replaces accumulated deltas", () => {
    let state = initialClientState();
    state = reduceClientState(
      state,
      event(1, "message.delta", {
        itemId: "a1",
        data: { text: "draft" },
      }),
    );
    state = reduceClientState(
      state,
      event(2, "message.final", {
        itemId: "a1",
        data: { text: "final" },
      }),
    );

    expect(selectItems(state)[0]?.text).toBe("final");
    expect(selectItems(state)[0]?.placeholder).toBe(false);
  });

  test("duplicate or lower seq is dropped", () => {
    let state = initialClientState();
    state = reduceClientState(
      state,
      event(2, "message.delta", {
        itemId: "a1",
        data: { text: "kept" },
      }),
    );
    const before = state;
    state = reduceClientState(
      state,
      event(2, "message.delta", {
        itemId: "a1",
        data: { text: "duplicate" },
      }),
    );
    state = reduceClientState(
      state,
      event(1, "message.user", {
        itemId: "m1",
        data: { text: "stale" },
      }),
    );

    expect(state).toBe(before);
    expect(selectItems(state)).toHaveLength(1);
    expect(selectItems(state)[0]?.text).toBe("kept");
    expect(selectLastSeq(state)).toBe(2);
  });

  test("unknown event type becomes a placeholder without throwing", () => {
    let state = initialClientState();
    state = reduceClientState(
      state,
      event(1, "future.event", {
        itemId: "x1",
        data: { text: "from the future" },
      }),
    );
    state = reduceClientState(
      state,
      event(2, "message.user", {
        itemId: "m1",
        data: { text: "after" },
      }),
    );

    const items = selectItems(state);
    expect(items).toHaveLength(2);
    expect(items[0]?.placeholder).toBe(true);
    expect(items[0]?.type).toBe("future.event");
    expect(items[1]?.placeholder).toBe(false);
    expect(selectLastSeq(state)).toBe(2);
    expect(isKnownSessionEventType("future.event")).toBe(false);
    expect(isKnownSessionEventType("message.delta")).toBe(true);
  });

  test("retention cap drops oldest items and lastSeq never rewinds", () => {
    let state = initialClientState();
    for (let seq = 1; seq <= MAX_CLIENT_ITEMS + 3; seq += 1) {
      state = reduceClientState(state, event(seq, "message.user"));
    }
    const items = selectItems(state);
    expect(items).toHaveLength(MAX_CLIENT_ITEMS);
    expect(items[0]?.id).toBe(
      `seq:${MAX_CLIENT_ITEMS + 3 - MAX_CLIENT_ITEMS + 1}`,
    );
    expect(selectLastSeq(state)).toBe(MAX_CLIENT_ITEMS + 3);
    const before = state;
    state = reduceClientState(state, event(1, "message.user"));
    expect(state).toBe(before);
  });

  test("events without itemId each append their own item", () => {
    let state = initialClientState();
    state = reduceClientState(state, event(1, "turn.started"));
    state = reduceClientState(state, event(2, "usage.recorded"));

    expect(selectItems(state).map((item) => item.id)).toEqual([
      "seq:1",
      "seq:2",
    ]);
    expect(selectItems(state)[0]?.text).toBe("");
  });
});
