export type LocalBackendSession = {
  readonly sessionId: string;
  lastSeq: number;
};

export type LocalBackend = {
  readonly sessions: ReadonlyMap<string, LocalBackendSession>;
  attach(input: { sessionId: string; lastSeq?: number }): LocalBackendSession;
  detach(input: { sessionId: string }): void;
};

export function createLocalBackend(): LocalBackend {
  const sessions = new Map<string, LocalBackendSession>();

  return {
    sessions: sessions as ReadonlyMap<string, LocalBackendSession>,
    attach({ sessionId, lastSeq }) {
      const existing = sessions.get(sessionId);
      const session: LocalBackendSession = {
        sessionId,
        lastSeq: lastSeq ?? existing?.lastSeq ?? 0,
      };
      sessions.set(sessionId, session);
      return session;
    },
    detach({ sessionId }) {
      sessions.delete(sessionId);
    },
  };
}
