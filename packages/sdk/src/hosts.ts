import {
  startSocketHost,
  type SocketHostDeps,
  type SocketHostHandle,
} from "@morse/adapters-local";
import { createHttpEndpoint } from "./http-endpoint";
import {
  createKernelHost,
  UnsupportedTransportError,
  type KernelHost,
  type KernelHostDeps,
} from "@morse/core/kernel";
import type {
  EndpointFactory,
  SessionEndpoint,
  SessionResponse,
  TransportKind,
} from "./endpoint";
import { toCoreTransport } from "./endpoint";

export { UnsupportedTransportError };
export type { KernelHostDeps, SocketHostHandle };

/**
 * Kernel host deps plus the loopback listen address for the socket
 * server. The address defaults to 127.0.0.1 on an ephemeral port.
 */
export type LocalHostDeps = SocketHostDeps;

/**
 * An endpoint factory that also owns the socket host lifecycle.
 * `start()` resolves the handle the factory lazily starts on first use.
 * `stop()` stops that handle and is a no-op before the first start.
 * A plain `EndpointFactory` cannot stop the server or the kernel host.
 */
export type LocalHost = EndpointFactory & {
  start(): Promise<SocketHostHandle>;
  stop(): Promise<void>;
};

/**
 * Deps for a remote server host. The endpoint dials `baseUrl` over
 * HTTP and SSE. `token` rides as a bearer token when set. No kernel
 * runs in this process for this host. The remote server stays owned
 * by the caller. Closing streams here never stops it.
 */
export interface ServerHostDeps {
  readonly baseUrl: string;
  readonly token?: string;
  readonly fetchFn?: typeof fetch;
}

function lazyEndpointFactory(
  deps: KernelHostDeps,
  transport: Exclude<TransportKind, "local">,
): EndpointFactory {
  let endpoint: SessionEndpoint | undefined;
  let startPromise: Promise<unknown> | undefined;

  return async (): Promise<SessionEndpoint> => {
    if (endpoint !== undefined) return endpoint;
    const host: KernelHost = createKernelHost(deps);
    const coreEndpoint: SessionEndpoint = host.endpointFor(
      toCoreTransport(transport),
    );
    startPromise ??= host.start();
    await startPromise;
    endpoint = coreEndpoint;
    return endpoint;
  };
}

export function embedHost(deps: KernelHostDeps): EndpointFactory {
  return lazyEndpointFactory(deps, "embed");
}

export function localHost(deps: LocalHostDeps): LocalHost {
  let handlePromise: Promise<SocketHostHandle> | undefined;

  const start = (): Promise<SocketHostHandle> => {
    handlePromise ??= startSocketHost(deps);
    return handlePromise;
  };

  const factory = async (): Promise<SessionEndpoint> => {
    const handle = await start();
    return handle.endpoint;
  };

  return Object.assign(factory, {
    start,
    async stop(): Promise<void> {
      if (handlePromise === undefined) return;
      const handle = await handlePromise.catch(() => undefined);
      await handle?.stop();
    },
  });
}

export function serverHost(deps: ServerHostDeps): EndpointFactory {
  if (
    deps === null ||
    typeof deps !== "object" ||
    typeof deps.baseUrl !== "string" ||
    deps.baseUrl.length === 0
  ) {
    throw new TypeError(
      "serverHost requires deps.baseUrl with a non-empty string.",
    );
  }
  const base = deps.baseUrl.replace(/\/$/, "");
  const fetchFn = deps.fetchFn ?? fetch;
  let endpoint: SessionEndpoint | undefined;

  return async (): Promise<SessionEndpoint> => {
    if (endpoint !== undefined) return endpoint;
    const http = createHttpEndpoint({
      baseUrl: deps.baseUrl,
      getToken: () => deps.token ?? "",
      ...(deps.fetchFn === undefined ? {} : { fetchFn: deps.fetchFn }),
    });
    endpoint = {
      info: http.info,
      subscribe: (fromSeq, onEvent) => http.subscribe(fromSeq, onEvent),
      async request(request): Promise<SessionResponse> {
        // The client HTTP transport has no session.close handler.
        // The wire close for this transport is DELETE on the session.
        if (request.method !== "session.close") {
          return http.request(request);
        }
        const id = request.id ?? null;
        const rawSid = request.params?.["sessionId"];
        const sid =
          typeof rawSid === "string" && rawSid !== "" ? rawSid : http.sessionId;
        if (sid === undefined) {
          return {
            jsonrpc: "2.0",
            id,
            error: {
              code: -32602,
              message: "Invalid params: sessionId is required",
            },
          };
        }
        try {
          const response = await fetchFn(
            `${base}/sessions/${encodeURIComponent(sid)}`,
            {
              method: "DELETE",
              headers: { authorization: `Bearer ${deps.token ?? ""}` },
            },
          );
          if (!response.ok && response.status !== 404) {
            return {
              jsonrpc: "2.0",
              id,
              error: {
                code: response.status === 401 ? -32001 : -32603,
                message: `server responded ${response.status}`,
                data: { kind: "http_error", status: response.status },
              },
            };
          }
          return { jsonrpc: "2.0", id, result: { sessionId: sid, lastSeq: 0 } };
        } catch (error) {
          return {
            jsonrpc: "2.0",
            id,
            error: {
              code: -32603,
              message: error instanceof Error ? error.message : String(error),
              data: { kind: "internal_error" },
            },
          };
        }
      },
    };
    return endpoint;
  };
}

export function createEndpoint(
  host: KernelHost,
  transport: TransportKind = "embed",
): SessionEndpoint {
  if (
    host === null ||
    typeof host !== "object" ||
    typeof host.endpointFor !== "function"
  ) {
    throw new TypeError("createEndpoint host must provide endpointFor.");
  }
  return host.endpointFor(toCoreTransport(transport));
}
