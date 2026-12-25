import type { SessionEvent, SessionRequest, SessionResponse } from "./session";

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
