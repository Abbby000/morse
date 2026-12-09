/**
 * Transport seam between a SessionProtocol handler and a byte-stream peer.
 * NDJSON framing per ADR-0001: one JSON object per line, newline terminated.
 * Outbound events reuse encodeEventFrame from socket-frames.ts.
 * Inbound lines are parsed and validated with validateEnvelope from
 * schema.ts before dispatch. A malformed line yields a typed JSON-RPC
 * error response (id null when unknown) and processing continues with the
 * next line; socket-frames throws for the same condition on the event
 * decoder, but a wire peer cannot catch a throw.
 * Handshake travels as the reserved method `rpc.handshake` whose params
 * are the SessionProfile. Dispatch is not gated on handshake here; the
 * handler owns that policy, matching session-handler.ts.
 */
import { validateEnvelope } from "@morse/protocol";
import { encodeEventFrame } from "@morse/protocol";
import {
  type SessionEvent,
  type SessionProfile,
  type SessionProtocol,
  type SessionRequest,
  type SessionResponse,
} from "@morse/protocol";

/** Reserved JSON-RPC method carrying the session profile handshake. */
export const HANDSHAKE_METHOD = "rpc.handshake";

/** JSON-RPC request for the handshake. Params are the SessionProfile. */
export type HandshakeRequest = {
  readonly jsonrpc: "2.0";
  readonly method: typeof HANDSHAKE_METHOD;
  readonly params?: SessionProfile;
  readonly id?: string | number | null;
};

/** Serialize one request as a single newline-terminated NDJSON frame. */
export function encodeRequestFrame(
  request: SessionRequest | HandshakeRequest,
): string {
  return `${JSON.stringify(request)}\n`;
}

/** Serialize one response as a single newline-terminated NDJSON frame. */
export function encodeResponseFrame(response: SessionResponse): string {
  return `${JSON.stringify(response)}\n`;
}

/** Minimal byte-stream peer. Mirrors the Bun.Socket write/data shape. */
export type ByteStreamPeer = {
  write(chunk: string | Uint8Array): void | Promise<void>;
  onData(cb: (chunk: string | Uint8Array) => void): void | (() => void);
  onClose?(cb: () => void): void;
};

export type SessionTransportHandle = {
  readonly closed: boolean;
  close(): void;
};

export type AttachSessionTransportOptions = {
  /** First seq to replay from handler.eventsFrom. Defaults to 0. */
  readonly replayFromSeq?: number;
};

const HANDSHAKE_METHOD_NAME: string = HANDSHAKE_METHOD;

function responseId(parsed: unknown): string | number | null {
  if (typeof parsed !== "object" || parsed === null) return null;
  const id = (parsed as Record<string, unknown>)["id"];
  return typeof id === "string" || typeof id === "number" || id === null
    ? id
    : null;
}

function errorResponse(
  id: string | number | null,
  code: number,
  message: string,
  data?: unknown,
): SessionResponse {
  return {
    jsonrpc: "2.0",
    id,
    error: { code, message, ...(data === undefined ? {} : { data }) },
  };
}

export function attachSessionTransport(
  handler: SessionProtocol,
  peer: ByteStreamPeer,
  options: AttachSessionTransportOptions = {},
): SessionTransportHandle {
  let closed = false;
  let buffer = "";
  const decoder = new TextDecoder();
  let queue: Promise<void> = Promise.resolve();

  const processLine = async (line: string): Promise<void> => {
    if (closed || line.trim() === "") return;
    let parsed: unknown;
    try {
      parsed = JSON.parse(line);
    } catch {
      await peer.write(
        encodeResponseFrame(
          errorResponse(null, -32700, "Parse error", {
            kind: "parse_error",
          }),
        ),
      );
      return;
    }

    const record =
      typeof parsed === "object" && parsed !== null
        ? (parsed as Record<string, unknown>)
        : null;
    const id = responseId(parsed);
    const isNotification = record !== null && !("id" in record);

    if (record?.["method"] === HANDSHAKE_METHOD_NAME) {
      // negotiate validates every profile field at runtime.
      const profile = record["params"] as SessionProfile; // typed-ok: negotiate refuses a bad or non-object profile
      const result = handler.handshake(profile);
      if (isNotification) return;
      await peer.write(
        encodeResponseFrame(
          result.accepted
            ? { jsonrpc: "2.0", id, result }
            : errorResponse(id, result.code, result.message, {
                kind: "handshake_rejected",
                accepted: false,
              }),
        ),
      );
      return;
    }

    const validation = validateEnvelope(parsed);
    if (!validation.ok) {
      await peer.write(
        encodeResponseFrame(
          errorResponse(id, validation.code, validation.message, {
            kind: "invalid_request",
          }),
        ),
      );
      return;
    }

    const request = parsed as SessionRequest; // typed-ok: validateEnvelope checked the envelope shape above
    const response = await handler.dispatch(request);
    if (isNotification) return;
    await peer.write(encodeResponseFrame(response));
  };

  const methodOf = (text: string): string | undefined => {
    try {
      const parsed: unknown = JSON.parse(text);
      if (
        typeof parsed !== "object" ||
        parsed === null ||
        !("method" in parsed) ||
        typeof parsed.method !== "string"
      ) {
        return undefined;
      }
      return parsed.method;
    } catch {
      return undefined;
    }
  };

  const enqueueLine = (line: string): void => {
    const clean = line.replace(/\r$/, "");
    const method = methodOf(clean);
    if (method === "approval.respond" || method === "turn.interrupt") {
      // These answer a turn already in flight. Queueing them behind
      // that turn deadlocks sync approval and cancel.
      void processLine(clean).catch(() => {
        // A failed line must not stall the lines behind it.
      });
      return;
    }
    queue = queue
      .then(() => processLine(clean))
      .catch(() => {
        // A failed line must not stall the lines behind it.
      });
  };

  const onData = (chunk: string | Uint8Array): void => {
    if (closed) return;
    buffer +=
      typeof chunk === "string"
        ? chunk
        : decoder.decode(chunk, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop() ?? "";
    for (const line of lines) enqueueLine(line);
  };

  const unsubscribe = peer.onData(onData);

  const iterator = handler
    .eventsFrom(options.replayFromSeq ?? 0)
    [Symbol.asyncIterator]();

  const forwardEvents = async (): Promise<void> => {
    try {
      for (;;) {
        const next = await iterator.next();
        if (next.done || closed) break;
        await peer.write(encodeEventFrame(next.value as SessionEvent));
      }
    } catch {
      // Peer or handler stream failed; forwarding stops with the transport.
    } finally {
      void iterator.return?.().catch(() => {});
    }
  };
  void forwardEvents();

  const handle: SessionTransportHandle = {
    get closed() {
      return closed;
    },
    close(): void {
      if (closed) return;
      closed = true;
      if (typeof unsubscribe === "function") unsubscribe();
      // Detached: return() settles when the generator next wakes.
      void iterator.return?.().catch(() => {});
    },
  };

  if (peer.onClose) {
    peer.onClose(() => handle.close());
  }

  return handle;
}
