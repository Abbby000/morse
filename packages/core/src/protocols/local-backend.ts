import type { SessionProfile } from "@morse/protocol";

export type LocalBackendSession = {
  readonly sessionId: string;
  lastSeq: number;
  /** Approve mode from the session profile; mode.set writes here. */
  mode: SessionProfile["approve"];
};

export type LocalBackend = {
  readonly sessions: ReadonlyMap<string, LocalBackendSession>;
  attach(input: {
    sessionId: string;
    lastSeq?: number;
    mode?: SessionProfile["approve"];
  }): LocalBackendSession;
  detach(input: { sessionId: string }): void;
};

export function createLocalBackend(): LocalBackend {
  const sessions = new Map<string, LocalBackendSession>();

  return {
    sessions,
    attach({ sessionId, lastSeq, mode }) {
      const existing = sessions.get(sessionId);
      const session: LocalBackendSession = {
        sessionId,
        lastSeq: lastSeq ?? existing?.lastSeq ?? 0,
        mode: mode ?? existing?.mode ?? "sync",
      };
      sessions.set(sessionId, session);
      return session;
    },
    detach({ sessionId }) {
      sessions.delete(sessionId);
    },
  };
}
