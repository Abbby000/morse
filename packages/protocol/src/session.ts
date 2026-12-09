/**
 * Session Protocol types. Transport-agnostic, framed as JSON-RPC 2.0.
 * See docs/adr/0001-session-protocol.md and ARCHITECTURE.md:365-439.
 * Types only: no transport, no implementation, no caller migration.
 */

/** SemVer 2.0.0. Major change means an incompatible protocol. */
export const PROTOCOL_VERSION = "1.0.0";

/** Commands from ARCHITECTURE.md:388-396. */
export const SESSION_METHODS = [
  "session.create",
  "session.resume",
  "session.reset",
  "session.fork",
  "session.list",
  "session.close",
  "turn.submit",
  "turn.interrupt",
  "approval.respond",
  "mode.set",
  "world.query",
  "ledger.get",
  "checkpoint.restore",
  "capabilities.list",
] as const;

export type SessionMethod = (typeof SESSION_METHODS)[number];

export function isSessionMethod(value: string): value is SessionMethod {
  if (value.startsWith("rpc.")) return false;
  return SESSION_METHODS.some((method) => method === value);
}

/** JSON-RPC 2.0 request. `id` is absent for notifications. */
export type SessionRequest = {
  readonly jsonrpc: "2.0";
  readonly method: SessionMethod;
  readonly params?: Readonly<Record<string, unknown>>;
  readonly id?: string | number | null;
};

/** JSON-RPC 2.0 success or error response. Never both. */
export type SessionResponse = {
  readonly jsonrpc: "2.0";
  readonly id: string | number | null;
  readonly result?: unknown;
  readonly error?: {
    readonly code: number;
    readonly message: string;
    readonly data?: unknown;
  };
};

/** Every event carries ordering and session identity. */
export type SessionEvent = {
  readonly seq: number;
  readonly sessionId: string;
  readonly turnId?: string;
  readonly itemId?: string;
  readonly ts: string;
  readonly type: string;
  readonly data?: Readonly<Record<string, unknown>>;
};

export function isSessionEvent(value: unknown): value is SessionEvent {
  if (typeof value !== "object" || value === null) return false;
  const event = value as Record<string, unknown>; // typed-ok: object and non-null checked above
  return (
    typeof event["seq"] === "number" &&
    typeof event["sessionId"] === "string" &&
    (event["itemId"] === undefined || typeof event["itemId"] === "string") &&
    typeof event["ts"] === "string" &&
    typeof event["type"] === "string"
  );
}

/** Surface profile from Interaction Surfaces...md:68-77. */
export type SessionProfile = {
  readonly protocolVersion: string;
  readonly approve: "sync" | "async" | "none";
  readonly policyCeiling: "read-only" | "propose" | "apply" | "autonomous";
};

export type HandshakeResult = {
  readonly accepted: true;
  readonly profile: SessionProfile;
};

export type HandshakeRejection = {
  readonly accepted: false;
  readonly code: number;
  readonly message: string;
};

/** The interface a kernel and a client implement. No transport in this module. */
export interface SessionProtocol {
  readonly version: string;
  handshake(profile: SessionProfile): HandshakeResult | HandshakeRejection;
  dispatch(request: SessionRequest): Promise<SessionResponse>;
  eventsFrom(lastSeq: number): AsyncIterable<SessionEvent>;
}
