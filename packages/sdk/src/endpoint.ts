import type { KernelHost, KernelHostTransport } from "@morse/core/kernel";
import type {
  EndpointInfo,
  SessionEndpoint,
  SessionEvent,
  SessionMethod,
  SessionRequest,
  SessionResponse,
  Unsubscribe,
} from "@morse/protocol";

export type {
  EndpointInfo,
  SessionEndpoint,
  SessionEvent,
  SessionMethod,
  SessionRequest,
  SessionResponse,
  Unsubscribe,
};
export type { KernelHost, KernelHostTransport };

export interface ToolDescriptor {
  readonly name: string;
}

export type SessionGrant = string;

export type TransportKind = "embed" | "local" | "server";

const CORE_TRANSPORT: Record<TransportKind, KernelHostTransport> = {
  embed: "embed",
  local: "socket",
  server: "http-sse",
};

export function toCoreTransport(transport: TransportKind): KernelHostTransport {
  return CORE_TRANSPORT[transport];
}

export type EndpointFactory = () => SessionEndpoint | Promise<SessionEndpoint>;
