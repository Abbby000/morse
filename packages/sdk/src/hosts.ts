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
export type { KernelHostDeps };

export interface LocalHostDeps extends KernelHostDeps {
  readonly socketPath?: string;
}

export interface ServerHostDeps extends KernelHostDeps {
  readonly baseUrl?: string;
  readonly token?: string;
}

function lazyEndpointFactory(
  deps: KernelHostDeps,
  transport: TransportKind,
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

export function localHost(deps: LocalHostDeps): EndpointFactory {
  const { socketPath: _socketPath, ...kernelDeps } = deps;
  void _socketPath;
  return lazyEndpointFactory(kernelDeps, "local");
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
