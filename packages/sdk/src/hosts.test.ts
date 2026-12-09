import { describe, expect, test } from "bun:test";
import { createMorseAgent } from "./agent";
import { toCoreTransport, type SessionEvent } from "./endpoint";
import {
  embedHost,
  localHost,
  serverHost,
  UnsupportedTransportError,
} from "./hosts";
import { openSession } from "./session";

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

describe("transport mapping", () => {
  test("SDK transport kinds map to core transport names", () => {
    expect(toCoreTransport("embed")).toBe("embed");
    expect(toCoreTransport("local")).toBe("socket");
    expect(toCoreTransport("server")).toBe("http-sse");
  });
});

describe("embedHost on the real kernel host", () => {
  test("createMorseAgent, openSession, send, events, and close run against the kernel", async () => {
    const turns: { sessionId: string; text: string }[] = [];
    const agent = createMorseAgent({
      createEndpoint: embedHost({
        runTurn: async (input) => {
          turns.push({ sessionId: input.sessionId, text: input.text });
        },
        createSessionId: () => "sdk-session-1",
        now: () => "2026-12-09T00:00:00.000Z",
      }),
      tools: [{ name: "read" }],
    });

    const session = await openSession(agent, {
      cwd: "/workspace",
      grants: ["session:write"],
    });
    expect(session.sessionId).toBe("sdk-session-1");

    const received: SessionEvent[] = [];
    const unsubscribe = session.events((event) => {
      received.push(event);
    });

    await session.send("summarize the README");
    expect(turns).toEqual([
      { sessionId: "sdk-session-1", text: "summarize the README" },
    ]);

    const delivered = await waitFor(received, 2);
    expect(delivered.map((event) => event.type)).toContain("turn.accepted");
    expect(delivered.map((event) => event.type)).toContain("turn.completed");

    unsubscribe();
    await session.close();
  });

  test("factory reuse returns the same endpoint", async () => {
    const factory = embedHost({
      runTurn: async () => {},
      now: () => "2026-12-09T00:00:00.000Z",
    });

    const first = await factory();
    const second = await factory();

    expect(second).toBe(first);
    expect(first.info.transport).toBe("embed");
  });
});

describe("localHost and serverHost before their transports land", () => {
  test("localHost construction does not throw and its factory rejects naming socket", async () => {
    let factory: ReturnType<typeof localHost>;
    expect(() => {
      factory = localHost({
        runTurn: async () => {},
        socketPath: "/tmp/morse-sdk-test.sock",
      });
    }).not.toThrow();

    let error: unknown;
    try {
      await factory!();
    } catch (caught) {
      error = caught;
    }
    expect(error).toBeInstanceOf(UnsupportedTransportError);
    expect((error as UnsupportedTransportError).transport).toBe("socket");
    expect((error as Error).message).toContain("socket");
  });

  test("serverHost construction does not throw and its factory rejects naming http-sse", async () => {
    let factory: ReturnType<typeof serverHost>;
    expect(() => {
      factory = serverHost({
        runTurn: async () => {},
        baseUrl: "https://example.invalid",
        token: "test-token",
      });
    }).not.toThrow();

    let error: unknown;
    try {
      await factory!();
    } catch (caught) {
      error = caught;
    }
    expect(error).toBeInstanceOf(UnsupportedTransportError);
    expect((error as UnsupportedTransportError).transport).toBe("http-sse");
    expect((error as Error).message).toContain("http-sse");
  });
});
