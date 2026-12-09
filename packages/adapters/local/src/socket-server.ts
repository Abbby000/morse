/**
 * Loopback TCP listener adapting Bun sockets to the NDJSON session transport.
 *
 * This is TCP on 127.0.0.1, not a unix socket: TCP loopback works on Windows,
 * and the unix-socket decision is still pending. Do not read "socket" here as
 * a unix domain socket.
 *
 * The NDJSON transport itself (`attachSessionTransport` in core) is injected
 * rather than imported: `@morse/core` public exports expose the session types
 * via `./protocols`, but that barrel does not re-export transport-socket and
 * core's package exports define no subpath for it, so this adapter cannot
 * import the runtime transport without crossing the public surface. The host
 * composes the two halves. A type-only import of `SessionProtocol` is used
 * because that type is public.
 */
import type { SessionProtocol } from "@morse/core/protocols";

/** Byte-stream peer shape the transport writes to and reads from. */
export type ByteStreamPeerLike = {
  write(chunk: string | Uint8Array): void | Promise<void>;
  onData(
    cb: (chunk: string | Uint8Array) => void,
  ): void | (() => void);
  onClose?(cb: () => void): void;
};

export type SessionTransportHandleLike = {
  readonly closed: boolean;
  close(): void;
};

/** Signature of core's `attachSessionTransport`, supplied by the host. */
export type AttachSessionTransportLike = (
  handler: SessionProtocol,
  peer: ByteStreamPeerLike,
  options?: { readonly replayFromSeq?: number },
) => SessionTransportHandleLike;

export type SocketServerOptions = {
  /** Called once per connection. Return a shared handler to replay across reconnects. */
  readonly createHandler: () => SessionProtocol;
  /** The core NDJSON transport attach, injected by the host (see header). */
  readonly attachTransport: AttachSessionTransportLike;
  /** Defaults to 127.0.0.1 (loopback only). */
  readonly host?: string;
  /** Defaults to 0, an ephemeral port; read the actual port from the handle. */
  readonly port?: number;
  /**
   * First seq to replay on each connection, passed to the transport. A
   * function is evaluated per connection with its zero-based index, so a
   * reconnect can resume after the seq it last saw.
   */
  readonly replayFromSeq?:
    | number
    | ((connectionIndex: number) => number | undefined);
};

export type SocketServerHandle = {
  readonly hostname: string;
  /** The actual bound port (the ephemeral choice when 0 was requested). */
  readonly port: number;
  /** Closes the listener and every active socket. Safe to call twice. */
  stop(): void;
};

type ConnectionState = {
  socket: Bun.Socket<ConnectionState>;
  closed: boolean;
  onDataCb: ((chunk: string | Uint8Array) => void) | undefined;
  onCloseCb: (() => void) | undefined;
  transport: SessionTransportHandleLike | undefined;
};

export function createSocketServer(
  options: SocketServerOptions,
): SocketServerHandle {
  const connections = new Set<ConnectionState>();
  let connectionIndex = 0;
  let stopped = false;

  const cleanup = (state: ConnectionState): void => {
    if (state.closed && state.transport === undefined) {
      connections.delete(state);
      return;
    }
    const wasClosed = state.closed;
    state.closed = true;
    connections.delete(state);
    if (!wasClosed) {
      try {
        state.onCloseCb?.();
      } catch {
        // A failing close callback must not take the listener down.
      }
    }
    state.onDataCb = undefined;
    try {
      state.transport?.close();
    } catch {
      // Transport close is best-effort during socket teardown.
    }
  };

  const closeSocket = (state: ConnectionState): void => {
    cleanup(state);
    try {
      state.socket.end();
    } catch {
      // Already closed; end() after close is a no-op we tolerate.
    }
  };

  const listener = Bun.listen<ConnectionState>({
    hostname: options.host ?? "127.0.0.1",
    port: options.port ?? 0,
    socket: {
      open(socket) {
        const index = connectionIndex;
        connectionIndex += 1;
        const state: ConnectionState = {
          socket,
          closed: false,
          onDataCb: undefined,
          onCloseCb: undefined,
          transport: undefined,
        };
        socket.data = state;
        connections.add(state);

        const peer: ByteStreamPeerLike = {
          write(chunk) {
            if (state.closed) return;
            try {
              socket.write(chunk);
            } catch {
              // Write-after-close is safe: the transport may flush late
              // writes while the socket is closing underneath it.
            }
          },
          onData(cb) {
            state.onDataCb = cb;
            return () => {
              if (state.onDataCb === cb) state.onDataCb = undefined;
            };
          },
          onClose(cb) {
            state.onCloseCb = cb;
          },
        };

        try {
          const handler = options.createHandler();
          const replayOption = options.replayFromSeq;
          const replayFromSeq =
            typeof replayOption === "function"
              ? replayOption(index)
              : replayOption;
          state.transport = options.attachTransport(
            handler,
            peer,
            replayFromSeq === undefined ? {} : { replayFromSeq },
          );
        } catch {
          // A handler or transport failure kills only this connection.
          closeSocket(state);
        }
      },
      data(socket, data) {
        const state = socket.data;
        if (state === undefined || state.closed) return;
        try {
          state.onDataCb?.(data);
        } catch {
          closeSocket(state);
        }
      },
      close(socket) {
        const state = socket.data;
        if (state !== undefined) cleanup(state);
      },
      error(socket) {
        const state = socket.data;
        if (state !== undefined) closeSocket(state);
      },
    },
  });

  return {
    hostname: listener.hostname,
    port: listener.port,
    stop() {
      if (stopped) return;
      stopped = true;
      for (const state of [...connections]) closeSocket(state);
      connections.clear();
      try {
        listener.stop(true);
      } catch {
        // Listener already stopped.
      }
    },
  };
}
