/**
 * Real loopback TCP round-trip: Bun.connect client -> adapters-local socket
 * server -> core NDJSON transport -> session handler over a kernel process.
 * Lives in core because createSessionHandler, attachSessionTransport and
 * createKernelProcess are not part of any public package export.
 */
import { describe, expect, test } from "bun:test";
import { createSocketServer } from "@morse/adapters-local";
import { createKernelProcess } from "../kernel/process";
import { createSessionHandler } from "./session-handler";
import {
  PROTOCOL_VERSION,
  isSessionEvent,
  type SessionEvent,
  type SessionResponse,
} from "@morse/protocol";
import {
  attachSessionTransport,
  encodeRequestFrame,
  HANDSHAKE_METHOD,
} from "./transport-socket";

async function waitFor(done: () => boolean, what: string): Promise<void> {
  const deadline = Date.now() + 3000;
  while (!done()) {
    if (Date.now() > deadline) throw new Error(`timed out waiting for ${what}`);
    await new Promise((resolve) => setTimeout(resolve, 1));
  }
}

async function connectClient(port: number) {
  let buffer = "";
  const responses: SessionResponse[] = [];
  const events: SessionEvent[] = [];
  const socket = await Bun.connect({
    hostname: "127.0.0.1",
    port,
    socket: {
      data(_socket, data) {
        buffer += new TextDecoder().decode(data);
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";
        for (const line of lines) {
          if (line.trim() === "") continue;
          const parsed: unknown = JSON.parse(line);
          if (
            typeof parsed === "object" &&
            parsed !== null &&
            "jsonrpc" in parsed
          ) {
            responses.push(parsed as SessionResponse);
          } else if (isSessionEvent(parsed)) {
            events.push(parsed);
          }
        }
      },
    },
  });
  return {
    socket,
    responses,
    events,
    write: (line: string) => socket.write(line),
    waitForResponse: (id: string | number) =>
      waitFor(
        () => responses.some((r) => r.id === id),
        `response ${String(id)}`,
      ),
    waitForEvents: (count: number) =>
      waitFor(() => events.length >= count, `${count} events`),
    response: (id: string | number) => responses.find((r) => r.id === id),
  };
}

const profile = {
  protocolVersion: PROTOCOL_VERSION,
  approve: "sync" as const,
  policyCeiling: "apply" as const,
};

describe("socket server over real loopback TCP", () => {
  test("handshake, create, submits, disconnect, reconnect replay from seq 3", async () => {
    const turns: { sessionId: string; text: string }[] = [];
    const kernel = createKernelProcess({
      runTurn: async (input) => {
        turns.push({ sessionId: input.sessionId, text: input.text });
      },
    });
    const handler = createSessionHandler({
      kernel,
      now: () => "2026-12-09T00:00:00.000Z",
    });
    const server = createSocketServer({
      // One shared handler: reconnect replay reads its event log.
      createHandler: () => handler,
      attachTransport: attachSessionTransport,
      // First connection from 0; the reconnect resumes after seq 3.
      replayFromSeq: (index) => (index === 0 ? 0 : 3),
    });
    try {
      expect(server.port).toBeGreaterThan(0);

      const first = await connectClient(server.port);
      first.write(
        encodeRequestFrame({
          jsonrpc: "2.0",
          method: HANDSHAKE_METHOD,
          params: profile,
          id: "hs",
        }),
      );
      await first.waitForResponse("hs");
      expect(first.response("hs")?.error).toBeUndefined();
      expect(first.response("hs")?.result).toMatchObject({ accepted: true });

      first.write(
        encodeRequestFrame({
          jsonrpc: "2.0",
          method: "session.create",
          params: { sessionId: "s1" },
          id: 1,
        }),
      );
      await first.waitForResponse(1);
      expect(first.response(1)?.result).toMatchObject({ sessionId: "s1" });

      first.write(
        encodeRequestFrame({
          jsonrpc: "2.0",
          method: "turn.submit",
          params: { sessionId: "s1", text: "hello" },
          id: 2,
        }),
      );
      await first.waitForResponse(2);
      expect(first.response(2)?.error).toBeUndefined();
      await first.waitForEvents(3);
      expect(first.events.map((e) => e.seq)).toEqual([1, 2, 3]);
      expect(first.events.map((e) => e.type)).toEqual([
        "session.created",
        "turn.accepted",
        "turn.completed",
      ]);

      // Second submit on the same connection: seq 4 and 5.
      first.write(
        encodeRequestFrame({
          jsonrpc: "2.0",
          method: "turn.submit",
          params: { sessionId: "s1", text: "again" },
          id: 3,
        }),
      );
      await first.waitForResponse(3);
      await first.waitForEvents(5);
      expect(first.events.map((e) => e.seq)).toEqual([1, 2, 3, 4, 5]);
      expect(turns).toEqual([
        { sessionId: "s1", text: "hello" },
        { sessionId: "s1", text: "again" },
      ]);

      first.socket.end();

      const second = await connectClient(server.port);
      await second.waitForEvents(2);
      expect(second.events.map((e) => e.seq)).toEqual([4, 5]);
      expect(second.events.map((e) => e.type)).toEqual([
        "turn.accepted",
        "turn.completed",
      ]);
      await new Promise((resolve) => setTimeout(resolve, 25));
      expect(second.events).toHaveLength(2);
      second.socket.end();
    } finally {
      server.stop();
      await kernel.stop();
    }
  });
});
