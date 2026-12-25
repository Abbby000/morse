import { connect } from "node:net";
import { createSocketEndpoint, type SocketStream } from "./socket-endpoint";
import {
  createKernelHost,
  type KernelHostDeps,
  type KernelSessionEndpoint,
} from "@morse/core/kernel";
import {
  attachSessionTransport,
  PROTOCOL_VERSION,
} from "@morse/core/protocols";
import { createSocketServer, type SocketServerHandle } from "./socket-server";

export type SocketHostDeps = KernelHostDeps & {
  /** Listen hostname. Defaults to 127.0.0.1 (loopback only). */
  readonly host?: string;
  /** Listen port. Defaults to 0, an ephemeral port chosen by the OS. */
  readonly port?: number;
  /**
   * First seq to replay on each connection, passed to the socket server.
   * A function is evaluated per connection with its zero-based index.
   */
  readonly replayFromSeq?:
    number | ((connectionIndex: number) => number | undefined);
};

/** The client endpoint plus a close for its stream. */
export type SocketHostEndpoint = KernelSessionEndpoint & {
  close(): Promise<void>;
};

export type SocketHostHandle = {
  readonly endpoint: SocketHostEndpoint;
  readonly hostname: string;
  /** The actual bound port (the ephemeral choice when 0 was requested). */
  readonly port: number;
  /**
   * Closes the client endpoint, the socket server, and the kernel host.
   * Safe to call twice.
   */
  stop(): Promise<void>;
};

function dialSocketStream(
  hostname: string,
  port: number,
  streams: Set<SocketStream>,
): Promise<SocketStream> {
  return new Promise<SocketStream>((resolve, reject) => {
    const socket = connect(port, hostname);
    const chunks: string[] = [];
    const waiters = new Set<() => void>();
    const decoder = new TextDecoder();
    let ended = false;

    const wakeAll = (): void => {
      for (const wake of [...waiters]) wake();
      waiters.clear();
    };

    const stream: SocketStream = {
      write(chunk) {
        if (ended) return;
        try {
          socket.write(chunk);
        } catch {
          finish();
        }
      },
      close() {
        finish();
        socket.destroy();
      },
      async *[Symbol.asyncIterator](): AsyncIterator<string> {
        for (;;) {
          const chunk = chunks.shift();
          if (chunk !== undefined) {
            yield chunk;
            continue;
          }
          if (ended) return;
          // eslint-disable-next-line no-await-in-loop -- the iterator must wait for the next chunk before it can yield
          await new Promise<void>((wake) => {
            waiters.add(wake);
          });
        }
      },
    };

    function finish(): void {
      if (ended) return;
      ended = true;
      streams.delete(stream);
      wakeAll();
    }

    socket.on("data", (chunk: Buffer) => {
      chunks.push(decoder.decode(chunk, { stream: true }));
      wakeAll();
    });
    socket.on("close", finish);
    socket.on("end", finish);
    socket.on("error", (error) => {
      finish();
      reject(error);
    });
    socket.once("connect", () => {
      streams.add(stream);
      resolve(stream);
    });
  });
}

export async function startSocketHost(
  deps: SocketHostDeps,
): Promise<SocketHostHandle> {
  const {
    host: listenHost = "127.0.0.1",
    port: listenPort = 0,
    replayFromSeq,
    ...kernelDeps
  } = deps;

  const streams = new Set<SocketStream>();
  let server: SocketServerHandle | undefined;
  let hostEndpoint: SocketHostEndpoint | undefined;

  const host = createKernelHost({
    ...kernelDeps,
    createSocketEndpoint: () => {
      if (hostEndpoint !== undefined) return hostEndpoint;
      const client = createSocketEndpoint(
        () => {
          if (server === undefined) {
            throw new Error("socket host server is not listening yet");
          }
          return dialSocketStream(server.hostname, server.port, streams);
        },
        { protocolVersion: PROTOCOL_VERSION },
      );
      const created: SocketHostEndpoint = {
        info: {
          transport: "socket",
          protocolVersion: PROTOCOL_VERSION,
        },
        request: (request) => client.request(request),
        subscribe: (fromSeq, onEvent) => client.subscribe(fromSeq, onEvent),
        close: () => client.close(),
      };
      hostEndpoint = created;
      return created;
    },
  });

  try {
    await host.start();
    server = createSocketServer({
      createHandler: () => host.sessionProtocol(),
      attachTransport: attachSessionTransport,
      host: listenHost,
      port: listenPort,
      ...(replayFromSeq === undefined ? {} : { replayFromSeq }),
    });
  } catch (error) {
    server?.stop();
    await host.stop().catch(() => undefined);
    throw error;
  }

  host.endpointFor("socket");
  if (hostEndpoint === undefined) {
    server.stop();
    await host.stop();
    throw new Error("socket host endpoint was not created");
  }
  const endpoint = hostEndpoint;
  let stopPromise: Promise<void> | undefined;

  return {
    endpoint,
    hostname: server.hostname,
    port: server.port,
    stop() {
      stopPromise ??= (async (): Promise<void> => {
        try {
          await endpoint.close();
        } catch {
          // Closing the endpoint is best effort during host teardown.
        }
        await Promise.all(
          [...streams].map(async (stream) => {
            try {
              await stream.close();
            } catch {
              // Stream already closed.
            }
          }),
        );
        server?.stop();
        await host.stop();
      })();
      return stopPromise;
    },
  };
}
