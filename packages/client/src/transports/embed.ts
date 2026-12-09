import type { SessionRequest, SessionResponse } from "@morse/protocol";
import type {
  SessionEvent,
  EndpointInfo,
  SessionEndpoint,
  Unsubscribe,
} from "../contract";

export type EmbedHandler = {
  request(request: SessionRequest): Promise<SessionResponse>;
  subscribe(
    fromSeq: number,
    onEvent: (event: SessionEvent) => void,
  ): Unsubscribe;
};

// Direct in-memory transport. The handler owns replay and request
// handling. This transport only forwards calls unchanged.
export function createEmbedEndpoint(
  handler: EmbedHandler,
  info: Partial<EndpointInfo> = {},
): SessionEndpoint {
  return {
    info: { transport: "embed", ...info },
    request(request: SessionRequest): Promise<SessionResponse> {
      return handler.request(request);
    },
    subscribe(
      fromSeq: number,
      onEvent: (event: SessionEvent) => void,
    ): Unsubscribe {
      return handler.subscribe(fromSeq, onEvent);
    },
  };
}
