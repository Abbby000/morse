/**
 * Fake surface for protocol conformance. It imports only the public protocol
 * module and holds no agent logic. No transport, no kernel, no tools.
 */
import {
  negotiate,
  validateEnvelope,
  type HandshakeRejection,
  type HandshakeResult,
  type SessionEvent,
  type SessionProfile,
  type SessionRequest,
  type SessionResponse,
} from "../packages/core/src/protocols";

export type FakeSurface = {
  handshake(profile: SessionProfile): HandshakeResult | HandshakeRejection;
  dispatch(request: SessionRequest): Promise<SessionResponse>;
  eventsFrom(lastSeq: number): AsyncIterable<SessionEvent>;
};

export type SurfaceKind = "cli" | "web" | "desktop";

/**
 * Thrown for a surface kind whose client tranche has not landed.
 * The conformance suite stays stubbed red for web and desktop so the
 * target is visible from day one instead of retrofitted later.
 */
export class SurfaceNotImplementedError extends Error {
  readonly surface: SurfaceKind;

  constructor(surface: SurfaceKind) {
    super(`surface "${surface}" is not implemented yet`);
    this.name = "SurfaceNotImplementedError";
    this.surface = surface;
  }
}

/**
 * Resolves a `--surface` selector to the fake surface for that kind.
 * `cli` is the implemented kind today. `terminal` is the legacy alias
 * for it. `web` and `desktop` throw until their tranches land. Any
 * other selector fails instead of silently picking a surface.
 */
export function resolveSurface(kind: string): FakeSurface {
  if (kind === "cli" || kind === "terminal") return createFakeSurface();
  if (kind === "web" || kind === "desktop") {
    throw new SurfaceNotImplementedError(kind);
  }
  throw new Error(`unknown surface "${kind}"`);
}

export function createFakeSurface(): FakeSurface {
  let sessions = 0;
  const events: SessionEvent[] = [
    {
      seq: 2,
      sessionId: "s1",
      ts: "2026-12-05T00:00:00Z",
      type: "turn.accepted",
    },
    {
      seq: 3,
      sessionId: "s1",
      ts: "2026-12-05T00:00:01Z",
      type: "action.output",
    },
  ];

  return {
    handshake: negotiate,
    async dispatch(request: SessionRequest): Promise<SessionResponse> {
      const checked = validateEnvelope(request);
      if (!checked.ok)
        return {
          jsonrpc: "2.0",
          id: request?.id ?? null,
          error: { code: checked.code, message: checked.message },
        };
      sessions += 1;
      return {
        jsonrpc: "2.0",
        id: request.id ?? null,
        result: { ok: true, sessions },
      };
    },
    async *eventsFrom(lastSeq: number) {
      for (const event of events) if (event.seq > lastSeq) yield event;
    },
  };
}
