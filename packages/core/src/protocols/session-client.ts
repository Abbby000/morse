/**
 * Client mirror of transport-socket.ts: speaks NDJSON to a session handler
 * behind attachSessionTransport (or any ByteStreamPeer carrying the same
 * framing). Requests are correlated by JSON-RPC id; server event frames
 * (raw SessionEvent objects, no envelope) are demuxed onto `events`.
 * This is the C0/C1 seam: a thin client (TUI, CLI, tests) drives the
 * protocol without importing agent internals.
 */
import {
  isSessionEvent,
  type SessionEvent,
  type SessionProfile,
  type SessionRequest,
  type SessionResponse,
} from "@morse/protocol";
import {
  encodeRequestFrame,
  HANDSHAKE_METHOD,
  type ByteStreamPeer,
} from "./transport-socket";

export type SessionClient = {
  /** Send the SessionProfile handshake; resolves with the server response. */
  handshake(profile: SessionProfile): Promise<SessionResponse>;
  /** Send one session method call; resolves with its JSON-RPC response. */
  dispatch(
    method: SessionRequest["method"],
    params?: Record<string, unknown>,
  ): Promise<SessionResponse>;
  /** Server events in seq order (single consumer). Ends on close(). */
  readonly events: AsyncIterable<SessionEvent>;
  close(): void;
};

export function createSessionClient(peer: ByteStreamPeer): SessionClient {
  let closed = false;
  let nextId = 1;
  let buffer = "";
  const decoder = new TextDecoder();
  const pending = new Map<
    number,
    {
      resolve: (r: SessionResponse) => void;
      reject: (e: Error) => void;
    }
  >();

  const bufferedEvents: SessionEvent[] = [];
  const waiters: (() => void)[] = [];
  const wake = (): void => {
    for (const resolve of waiters.splice(0)) resolve();
  };

  const events: AsyncIterable<SessionEvent> = {
    [Symbol.asyncIterator]: async function* () {
      for (;;) {
        const next = bufferedEvents.shift();
        if (next !== undefined) {
          yield next;
          continue;
        }
        if (closed) return;
        await new Promise<void>((resolve) => {
          waiters.push(resolve);
        });
      }
    },
  };

  const fail = (message: string): void => {
    for (const entry of pending.values()) entry.reject(new Error(message));
    pending.clear();
  };

  const client: SessionClient = {
    events,
    async handshake(profile) {
      if (closed) throw new Error("session transport closed");
      const id = nextId++;
      const response = new Promise<SessionResponse>((resolve, reject) => {
        pending.set(id, { resolve, reject });
      });
      await peer.write(
        encodeRequestFrame({
          jsonrpc: "2.0",
          method: HANDSHAKE_METHOD,
          params: profile,
          id,
        }),
      );
      return response;
    },
    async dispatch(method, params) {
      if (closed) throw new Error("session transport closed");
      const id = nextId++;
      const response = new Promise<SessionResponse>((resolve, reject) => {
        pending.set(id, { resolve, reject });
      });
      await peer.write(
        encodeRequestFrame({ jsonrpc: "2.0", method, params, id }),
      );
      return response;
    },
    close() {
      if (closed) return;
      closed = true;
      if (typeof unsubscribe === "function") unsubscribe();
      fail("session transport closed");
      wake();
    },
  };

  const onData = (chunk: string | Uint8Array): void => {
    if (closed) return;
    buffer +=
      typeof chunk === "string"
        ? chunk
        : decoder.decode(chunk, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop() ?? "";
    for (const line of lines) {
      const trimmed = line.replace(/\r$/, "");
      if (trimmed.trim() === "") continue;
      let parsed: unknown;
      try {
        parsed = JSON.parse(trimmed);
      } catch {
        continue;
      }
      if (typeof parsed !== "object" || parsed === null) continue;
      const record = parsed as Record<string, unknown>;
      if ("jsonrpc" in record) {
        const id = record["id"];
        if (typeof id === "number") {
          const entry = pending.get(id);
          if (entry !== undefined) {
            pending.delete(id);
            entry.resolve(parsed as SessionResponse);
          }
        }
        continue;
      }
      if (isSessionEvent(parsed)) {
        bufferedEvents.push(parsed);
        wake();
      }
    }
  };

  const unsubscribe = peer.onData(onData);
  if (peer.onClose) {
    peer.onClose(() => client.close());
  }

  return client;
}
