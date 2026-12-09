import {
  startSocketHost,
  type SocketHostDeps,
  type SocketHostHandle,
} from "@morse/adapters-local";
import {
  createKernelHost,
  UnsupportedTransportError,
  type KernelHost,
  type KernelHostDeps,
} from "@morse/core/kernel";
import type {
  EndpointFactory,
  SessionEndpoint,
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

export interface ServerHostDeps extends KernelHostDeps {
  readonly baseUrl?: string;
  readonly token?: string;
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
  const { baseUrl: _baseUrl, token: _token, ...kernelDeps } = deps;
  void _baseUrl;
  void _token;
  return lazyEndpointFactory(kernelDeps, "server");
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
