import type { SessionRequest, SessionResponse } from "@morse/protocol";
import type {
  SessionEvent,
  EndpointInfo,
  SessionEndpoint,
  Unsubscribe,
} from "../contract";

// Minimal byte-stream peer the host supplies. The stream stays platform
// free because the host owns the real socket. Chunks are strings split
// and rejoined by the NDJSON reader below.
export type SocketStream = {
  write(chunk: string): void | Promise<void>;
  close(): void | Promise<void>;
  [Symbol.asyncIterator](): AsyncIterator<string>;
};

export type SocketConnect = () => SocketStream | Promise<SocketStream>;

export type SocketEndpoint = SessionEndpoint & {
  close(): Promise<void>;
};

type Pending = {
  resolve(response: SessionResponse): void;
  reject(error: Error): void;
};

type Subscriber = {
  onEvent(event: SessionEvent): void;
  lastSeq: number;
};

const CLOSED_MESSAGE = "socket transport closed";

function isEventFrame(value: unknown): value is SessionEvent {
  if (typeof value !== "object" || value === null) return false;
  const event = value as Record<string, unknown>; // typed-ok: object and non-null checked above
  const seq = event["seq"];
  return (
    typeof seq === "number" &&
    Number.isFinite(seq) &&
    seq > 0 &&
    typeof event["sessionId"] === "string" &&
    typeof event["ts"] === "string" &&
    typeof event["type"] === "string" &&
    (event["turnId"] === undefined || typeof event["turnId"] === "string") &&
    (event["itemId"] === undefined || typeof event["itemId"] === "string") &&
    (event["data"] === undefined ||
      (typeof event["data"] === "object" &&
        event["data"] !== null &&
        !Array.isArray(event["data"])))
  );
}

// NDJSON socket transport. Request and response frames carry a JSON-RPC
// id and correlate by it. Event frames are raw events with no envelope.
// There is no subscribe frame on this wire. The server side starts its
// replay from an attach option, so subscribe keeps a local seq cursor.
export function createSocketEndpoint(
  connect: SocketConnect,
  info: Partial<EndpointInfo> = {},
): SocketEndpoint {
  let closed = false;
  let stream: SocketStream | null = null;
  let streamPromise: Promise<SocketStream> | null = null;
  let nextId = 1;
  let buffer = "";
  const pending = new Map<string | number, Pending>();
  const subscribers = new Set<Subscriber>();

  function failPending(error: Error): void {
    for (const entry of pending.values()) entry.reject(error);
    pending.clear();
  }

  function deliver(event: SessionEvent): void {
    for (const subscriber of [...subscribers]) {
      if (event.seq <= subscriber.lastSeq) continue;
      subscriber.lastSeq = event.seq;
      try {
        subscriber.onEvent(event);
      } catch {
        // A throwing subscriber must not stall the other subscribers
        // or the inbound pump.
      }
    }
  }

  function processLine(line: string): void {
    const trimmed = line.replace(/\r$/, "");
    if (trimmed.trim() === "") return;
    let parsed: unknown;
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      return;
    }
    if (typeof parsed !== "object" || parsed === null) return;
    const record = parsed as Record<string, unknown>; // typed-ok: object and non-null checked above
    if ("jsonrpc" in record) {
      const id = record["id"];
      if (typeof id === "string" || typeof id === "number") {
        const entry = pending.get(id);
        if (entry !== undefined) {
          pending.delete(id);
          entry.resolve(parsed as SessionResponse); // typed-ok: jsonrpc frame from the connected host endpoint
        }
      }
      return;
    }
    if (isEventFrame(parsed)) deliver(parsed);
  }

  async function pump(peer: SocketStream): Promise<void> {
    try {
      for await (const chunk of peer) {
        if (closed) break;
        buffer += chunk;
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";
        for (const line of lines) processLine(line);
      }
    } catch {
      // Stream failure rejects pending requests below. Subscribers
      // simply stop receiving events.
    }
    failPending(new Error(CLOSED_MESSAGE));
  }

  function ensureStream(): Promise<SocketStream> {
    if (streamPromise !== null) return streamPromise;
    streamPromise = (async () => {
      const peer = await connect();
      stream = peer;
      if (closed) {
        try {
          await peer.close();
        } catch {
          // Already closed by the endpoint close path.
        }
        throw new Error(CLOSED_MESSAGE);
      }
      void pump(peer);
      return peer;
    })();
    void streamPromise.catch(() => undefined);
    return streamPromise;
  }

  async function close(): Promise<void> {
    if (closed) return;
    closed = true;
    subscribers.clear();
    failPending(new Error(CLOSED_MESSAGE));
    const peer =
      stream ??
      (streamPromise !== null ? await streamPromise.catch(() => null) : null);
    try {
      await peer?.close();
    } catch {
      // Closing is best effort. The pump ends either way.
    }
  }

  return {
    info: { transport: "socket", ...info },
    async request(request: SessionRequest): Promise<SessionResponse> {
      if (closed) throw new Error(CLOSED_MESSAGE);
      const peer = await ensureStream();
      if (closed) throw new Error(CLOSED_MESSAGE);
      let id: string | number;
      if (typeof request.id === "string" || typeof request.id === "number") {
        id = request.id;
      } else {
        id = nextId;
        while (pending.has(id)) {
          nextId += 1;
          id = nextId;
        }
        nextId += 1;
      }
      if (pending.has(id)) {
        throw new Error(`duplicate request id: ${String(id)}`);
      }
      const response = new Promise<SessionResponse>((resolve, reject) => {
        pending.set(id, { resolve, reject });
      });
      try {
        await peer.write(`${JSON.stringify({ ...request, id })}\n`);
      } catch (error) {
        pending.delete(id);
        throw error;
      }
      return response;
    },
    subscribe(
      fromSeq: number,
      onEvent: (event: SessionEvent) => void,
    ): Unsubscribe {
      if (closed) return () => undefined;
      const subscriber: Subscriber = { onEvent, lastSeq: fromSeq };
      subscribers.add(subscriber);
      void ensureStream().catch(() => undefined);
      return () => {
        subscribers.delete(subscriber);
      };
    },
    close,
  };
}
