import { describe, expect, test } from "bun:test";
import type { SessionEvent, SessionRequest } from "@morse/protocol";
import { startSocketHost } from "./socket-host";

const req = (
  method: SessionRequest["method"],
  params?: Record<string, unknown>,
  id: string | number = 1,
): SessionRequest => ({ jsonrpc: "2.0", method, params, id });

async function waitFor(
  seen: readonly SessionEvent[],
  count: number,
  attempt = 0,
): Promise<SessionEvent[]> {
  if (seen.length >= count) return [...seen];
  if (attempt >= 200) {
    throw new Error(
      `timed out waiting for ${count} events, saw ${seen.length}`,
    );
  }
  await new Promise((resolve) => setTimeout(resolve, 5));
  return waitFor(seen, count, attempt + 1);
}

describe("startSocketHost", () => {
  test("serves session.create, turn.submit, events, and close over a real socket", async () => {
    const turns: { sessionId: string; text: string }[] = [];
    const handle = await startSocketHost({
      runTurn: async (input) => {
        turns.push({ sessionId: input.sessionId, text: input.text });
      },
      now: () => "2026-12-09T00:00:00.000Z",
    });
    try {
      expect(handle.hostname).toBe("127.0.0.1");
      expect(handle.port).toBeGreaterThan(0);
      expect(handle.endpoint.info.transport).toBe("socket");

      const seen: SessionEvent[] = [];
      const unsubscribe = handle.endpoint.subscribe(0, (event) => {
        seen.push(event);
      });

      const created = await handle.endpoint.request(
        req("session.create", { sessionId: "s1" }),
      );
      expect(created.error).toBeUndefined();

      const submitted = await handle.endpoint.request(
        req("turn.submit", { sessionId: "s1", text: "hello socket" }, 2),
      );
      expect(submitted.error).toBeUndefined();
      expect(turns).toEqual([{ sessionId: "s1", text: "hello socket" }]);

      const delivered = await waitFor(seen, 3);
      unsubscribe();
      expect(delivered.map((event) => event.type)).toEqual([
        "session.created",
        "turn.accepted",
        "turn.completed",
      ]);
      expect(delivered.map((event) => event.seq)).toEqual([1, 2, 3]);

      const closed = await handle.endpoint.request(
        req("session.close", { sessionId: "s1" }, 3),
      );
      expect(closed.error).toBeUndefined();
    } finally {
      await handle.stop();
    }

    await handle.stop();
    await expect(
      handle.endpoint.request(req("session.list", undefined, 4)),
    ).rejects.toThrow();
  });
});
