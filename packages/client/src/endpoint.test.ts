import { describe, expect, test } from "bun:test";
import type { SessionRequest, SessionResponse } from "@morse/protocol";
import type { SessionEvent, ClientSurface, SessionEndpoint } from "./contract";
import { createMorseClient } from "./endpoint";
import type { ClientState } from "./state/reducer";
import { selectItems, selectLastSeq } from "./state/selectors";
import { createEmbedEndpoint } from "./transports/embed";

function fakeSurface(): {
  surface: ClientSurface<ClientState>;
  renders: ClientState[];
  calls: string[];
} {
  const renders: ClientState[] = [];
  const calls: string[] = [];
  return {
    renders,
    calls,
    surface: {
      mount: () => {
        calls.push("mount");
        return Promise.resolve();
      },
      render: (state) => {
        renders.push(state);
      },
      teardown: () => {
        calls.push("teardown");
        return Promise.resolve();
      },
    },
  };
}

describe("createMorseClient", () => {
  test("mount renders replayed state and teardown detaches", async () => {
    const listeners = new Set<(event: SessionEvent) => void>();
    const endpoint: SessionEndpoint = createEmbedEndpoint({
      request: (request: SessionRequest): Promise<SessionResponse> =>
        Promise.resolve({
          jsonrpc: "2.0",
          id: request.id ?? null,
          result: { echoed: request.method },
        }),
      subscribe(fromSeq, onEvent) {
        if (fromSeq === 0) {
          onEvent({
            seq: 1,
            sessionId: "s1",
            ts: "2026-01-01T00:00:01Z",
            type: "message.user",
            itemId: "m1",
            data: { text: "hi" },
          });
        }
        listeners.add(onEvent);
        return () => {
          listeners.delete(onEvent);
        };
      },
    });
    const client = createMorseClient(endpoint);
    const fake = fakeSurface();

    await client.mount(fake.surface);

    expect(fake.calls).toEqual(["mount"]);
    const lastRender = fake.renders.at(-1) as ClientState;
    expect(selectLastSeq(lastRender)).toBe(1);
    expect(selectItems(lastRender)[0]?.text).toBe("hi");

    const response = await client.request({
      jsonrpc: "2.0",
      method: "session.list",
      id: 3,
    });
    expect(response.result).toEqual({ echoed: "session.list" });

    await client.teardown();
    await client.teardown();
    expect(fake.calls).toEqual(["mount", "teardown"]);
    expect(listeners.size).toBe(0);
  });
});
