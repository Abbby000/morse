import { describe, expect, test } from "bun:test";
import type { SessionEvent } from "../contract";
import { createEmbedEndpoint } from "../transports/embed";
import type { ClientState } from "./reducer";
import { selectItems, selectLastSeq } from "./selectors";
import { createClientStore } from "./store";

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

describe("client store", () => {
  test("dispatch notifies subscribers and dropped events do not", () => {
    const store = createClientStore();
    const seen: ClientState[] = [];
    const unsubscribe = store.subscribe((state) => {
      seen.push(state);
    });

    store.dispatch(
      event(1, "message.user", {
        itemId: "m1",
        data: { text: "hi" },
      }),
    );
    store.dispatch(
      event(1, "message.user", {
        itemId: "m1",
        data: { text: "duplicate" },
      }),
    );
    unsubscribe();
    store.dispatch(
      event(2, "message.delta", {
        itemId: "a1",
        data: { text: "late" },
      }),
    );

    expect(seen).toHaveLength(1);
    expect(selectItems(seen[0] as ClientState)[0]?.text).toBe("hi");
    expect(selectLastSeq(store.getState())).toBe(2);
  });

  test("attach subscribes from the current lastSeq and folds replay", () => {
    const store = createClientStore();
    store.dispatch(
      event(1, "message.user", {
        itemId: "m1",
        data: { text: "hi" },
      }),
    );
    const endpoint = createEmbedEndpoint({
      request: () => Promise.resolve({ jsonrpc: "2.0", id: null, result: {} }),
      subscribe(fromSeq, onEvent) {
        const replayed = [
          event(1, "message.user", {
            itemId: "m1",
            data: { text: "hi" },
          }),
          event(2, "message.delta", {
            itemId: "a1",
            data: { text: "Hel" },
          }),
        ];
        for (const replay of replayed) {
          if (replay.seq > fromSeq) onEvent(replay);
        }
        return () => {};
      },
    });

    const detach = store.attach(endpoint);
    expect(selectLastSeq(store.getState())).toBe(2);
    expect(selectItems(store.getState()).map((item) => item.id)).toEqual([
      "m1",
      "a1",
    ]);

    detach();
  });
});
