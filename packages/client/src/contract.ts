// Client contract. Wire shapes come from @morse/protocol.
// Client-only shapes stay local below.

import type {
  SessionEvent as ProtocolSessionEvent,
  SessionRequest,
  SessionResponse,
} from "@morse/protocol";

// Retained public name for existing @morse/client consumers. It is
// the protocol SessionEvent re-exported unchanged.
export type SessionEvent = ProtocolSessionEvent;

export type Unsubscribe = () => void;

export type EndpointInfo = {
  readonly transport: string;
  readonly protocolVersion?: string | undefined;
  readonly sessionId?: string | undefined;
  readonly capabilities?: readonly string[] | undefined;
};

export interface SessionEndpoint {
  request(request: SessionRequest): Promise<SessionResponse>;
  subscribe(
    fromSeq: number,
    onEvent: (event: SessionEvent) => void,
  ): Unsubscribe;
  readonly info: EndpointInfo;
}

export type ClientOptions = {
  readonly fromSeq?: number | undefined;
};

export interface ClientSurface<State = unknown> {
  mount(endpoint: SessionEndpoint, options: ClientOptions): Promise<void>;
  render(state: State): void;
  teardown(): Promise<void>;
}
