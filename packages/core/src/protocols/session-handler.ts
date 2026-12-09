/**
 * In-process SessionProtocol handler over the local backend and a kernel
 * process. Delegates to injected seams; methods with no seam behind them
 * fail with a typed not-implemented JSON-RPC error instead of throwing.
 */
import { createEventLog, type EventLog } from "../events/stream";
import type { ApprovalResponder } from "./approval-responder";
import type { CapabilityRegistry } from "../capabilities/registry";
import {
  projectWorldModel,
  type ProjectionInput,
  type WorldModel,
  type WorldProjection,
} from "@morse/ontology";
import type { SessionStore } from "../ports/session";
import { APPROVE_MODES, negotiate } from "@morse/protocol";
import { createLocalBackend, type LocalBackend } from "./local-backend";
import {
  PROTOCOL_VERSION,
  type SessionEvent,
  type SessionProfile,
  type SessionProtocol,
  type SessionRequest,
  type SessionResponse,
} from "@morse/protocol";

/** The KernelProcess surface this handler needs (`kernel/process.ts`). */
export type SessionKernelLike = {
  sessionIds(): readonly string[];
  start(input: { sessionId: string }): Promise<void>;
  runTurn(input: { sessionId: string; text: string }): Promise<void>;
  /** Optional: abort the in-flight turn for a session (kernel/process.ts). */
  readonly interruptTurn?: (input: {
    sessionId: string;
  }) => Promise<void> | void;
};

export type SessionHandlerDeps = {
  readonly backend?: LocalBackend;
  readonly kernel: SessionKernelLike;
  /** Live event source; absent means replay the handler's own event buffer. */
  readonly eventsFrom?: (lastSeq: number) => AsyncIterable<SessionEvent>;
  readonly createSessionId?: () => string;
  readonly now?: () => string;
  // Optional host seams. Absent means the method is not implemented here.
  readonly interruptTurn?: (input: {
    sessionId: string;
    turnId?: string;
    params: Readonly<Record<string, unknown>>;
  }) => Promise<unknown> | unknown;
  readonly respondApproval?: (input: {
    sessionId: string;
    params: Readonly<Record<string, unknown>>;
  }) => Promise<unknown> | unknown;
  /**
   * Pending-approval registry. When no respondApproval hook is given,
   * approval.respond delivers {approvalId, approved} to this registry.
   * Absent both, approval.respond is typed not-implemented.
   */
  readonly approvalResponder?: ApprovalResponder;
  readonly setMode?: (input: {
    sessionId: string;
    mode: string;
    params: Readonly<Record<string, unknown>>;
  }) => Promise<unknown> | unknown;
  readonly queryWorld?: (input: {
    sessionId: string;
    params: Readonly<Record<string, unknown>>;
  }) => Promise<unknown> | unknown;
  /**
   * Host world model. When no queryWorld hook is given, world.query
   * projects this model (budgetTokens param required) via projectWorld,
   * defaulting to ontology's projectWorldModel. Absent both, world.query
   * is typed not-implemented.
   */
  readonly worldModel?: WorldModel;
  readonly projectWorld?: (input: ProjectionInput) => WorldProjection;
  readonly getLedger?: (input: {
    sessionId: string;
    params: Readonly<Record<string, unknown>>;
  }) => Promise<unknown> | unknown;
  /**
   * Host ledger provider (e.g. the verify ledger the agent loop built for
   * the session). When no getLedger hook is given, ledger.get returns the
   * provider's opaque payload for the session, or a typed
   * ledger_not_found when the provider has none. Absent both, ledger.get
   * is typed not-implemented.
   */
  readonly ledgerForSession?: (
    sessionId: string,
  ) => Readonly<Record<string, unknown>> | undefined;
  readonly restoreCheckpoint?: (input: {
    sessionId: string;
    params: Readonly<Record<string, unknown>>;
  }) => Promise<unknown> | unknown;
  /**
   * Clear the hosted session history. Absent means session.reset is
   * typed not-implemented.
   */
  readonly resetSession?: (input: {
    sessionId: string;
  }) => Promise<unknown> | unknown;
  /**
   * Host teardown for a hosted session. Absent means session.close falls
   * back to backend.detach; the handler still marks the session closed so
   * a kernel-known id stays unusable through this handler.
   */
  readonly closeSession?: (input: {
    sessionId: string;
  }) => Promise<unknown> | unknown;
  /**
   * Apply history items from a client-side recording fold. Sent as the
   * `items` param on session.resume. Absent means that form is typed
   * not-implemented; plain session.resume stays a reattach.
   */
  readonly resumeSession?: (input: {
    sessionId: string;
    readonly items: readonly unknown[];
  }) => Promise<unknown> | unknown;
  /**
   * Host checkpoint store. When no restoreCheckpoint hook is given,
   * checkpoint.restore loads via store.load(checkpointId) and returns the
   * checkpoint for host application (the handler holds no agent to apply
   * it to). Absent both, checkpoint.restore is typed not-implemented.
   */
  readonly sessionStore?: SessionStore;
  readonly listCapabilities?: (input: {
    params: Readonly<Record<string, unknown>>;
  }) => Promise<unknown> | unknown;
  /**
   * Host-built capability registry. When no listCapabilities hook is given,
   * capabilities.list delegates to registry.list(); absent both, it is
   * typed not-implemented. Hosts build grants (compose.ts) — the handler
   * never enumerates tools itself.
   */
  readonly capabilities?: CapabilityRegistry;
};

/** JSON-RPC server-error range (-32000..-32099) codes used by this handler. */
export const SESSION_ERROR_CODES = {
  notImplemented: -32000,
  sessionNotFound: -32004,
  sessionExists: -32005,
} as const;

const strParam = (
  params: Readonly<Record<string, unknown>> | undefined,
  key: string,
): string | undefined => {
  const value = params?.[key];
  return typeof value === "string" && value !== "" ? value : undefined;
};

const numParam = (
  params: Readonly<Record<string, unknown>> | undefined,
  key: string,
): number | undefined => {
  const value = params?.[key];
  return typeof value === "number" && Number.isFinite(value)
    ? value
    : undefined;
};

export function createSessionHandler(
  deps: SessionHandlerDeps,
): SessionProtocol {
  const backend = deps.backend ?? createLocalBackend();
  const now = deps.now ?? (() => new Date().toISOString());
  let sessionCounter = 0;
  const createSessionId =
    deps.createSessionId ??
    (() => {
      sessionCounter += 1;
      return `session-${sessionCounter}`;
    });
  let turnCounter = 0;
  /** Closed session ids mapped to their lastSeq at close, for idempotent close. */
  const closedSessions = new Map<string, number>();

  const eventLog: EventLog<Omit<SessionEvent, "seq">> =
    createEventLog<Omit<SessionEvent, "seq">>();
  const waiters = new Set<() => void>();
  eventLog.subscribe(() => {
    for (const notify of [...waiters]) notify();
    waiters.clear();
  });
  const emit = (
    sessionId: string,
    type: string,
    data?: Readonly<Record<string, unknown>>,
    turnId?: string,
  ): SessionEvent => {
    const sequenced = eventLog.append({
      sessionId,
      ...(turnId === undefined ? {} : { turnId }),
      ts: now(),
      type,
      ...(data === undefined ? {} : { data }),
    });
    const event: SessionEvent = { seq: sequenced.seq, ...sequenced.event };
    const session = backend.sessions.get(sessionId);
    if (session) session.lastSeq = event.seq;
    return event;
  };

  const isKnown = (sessionId: string): boolean =>
    !closedSessions.has(sessionId) &&
    (backend.sessions.has(sessionId) ||
      deps.kernel.sessionIds().includes(sessionId));

  const info = (sessionId: string) => ({
    sessionId,
    lastSeq: backend.sessions.get(sessionId)?.lastSeq ?? 0,
  });

  return {
    version: PROTOCOL_VERSION,

    handshake(profile: SessionProfile) {
      return negotiate(profile);
    },

    eventsFrom(lastSeq: number): AsyncIterable<SessionEvent> {
      if (deps.eventsFrom) return deps.eventsFrom(lastSeq);
      async function* stream(): AsyncGenerator<SessionEvent> {
        let cursor = lastSeq;
        let wake: (() => void) | undefined;
        try {
          for (;;) {
            // Register the waiter before the replay snapshot, so an emit
            // between snapshot and wait cannot be missed.
            const woke = new Promise<void>((resolve) => {
              wake = resolve;
              waiters.add(resolve);
            });
            const missed = eventLog.replay(cursor);
            if (missed.length === 0) await woke;
            if (wake) {
              waiters.delete(wake);
              wake = undefined;
            }
            for (const sequenced of missed) {
              cursor = sequenced.seq;
              yield { seq: sequenced.seq, ...sequenced.event };
            }
          }
        } finally {
          if (wake) waiters.delete(wake);
        }
      }
      return stream();
    },

    async dispatch(request: SessionRequest): Promise<SessionResponse> {
      const id = request.id ?? null;
      const ok = (result: unknown): SessionResponse => ({
        jsonrpc: "2.0",
        id,
        result,
      });
      const fail = (
        code: number,
        message: string,
        data?: unknown,
      ): SessionResponse => ({
        jsonrpc: "2.0",
        id,
        error: { code, message, ...(data === undefined ? {} : { data }) },
      });
      const invalidParams = (field: string): SessionResponse =>
        fail(-32602, `Invalid params: ${field} is required`, {
          kind: "invalid_params",
          field,
        });
      const notFound = (sessionId: string): SessionResponse =>
        fail(
          SESSION_ERROR_CODES.sessionNotFound,
          `session not found: ${sessionId}`,
          { kind: "session_not_found", sessionId },
        );
      const notImplemented = (): SessionResponse =>
        fail(
          SESSION_ERROR_CODES.notImplemented,
          `method not implemented: ${request.method}`,
          { kind: "not_implemented", method: request.method },
        );
      /** Session-scoped delegation: unknown session first, then the seam. */
      const scoped = async (
        sessionId: string | undefined,
        field: string,
        run: () => Promise<unknown> | unknown,
        hasSeam: boolean,
      ): Promise<SessionResponse> => {
        if (sessionId === undefined) return invalidParams(field);
        if (!isKnown(sessionId)) return notFound(sessionId);
        if (!hasSeam) return notImplemented();
        return ok(await run());
      };

      try {
        const params = request.params;
        switch (request.method) {
          case "session.create": {
            const sessionId =
              strParam(params, "sessionId") ?? createSessionId();
            const existed = backend.sessions.has(sessionId);
            const session = backend.attach({
              sessionId,
              ...(numParam(params, "lastSeq") === undefined
                ? {}
                : { lastSeq: numParam(params, "lastSeq") }),
            });
            await deps.kernel.start({ sessionId });
            closedSessions.delete(sessionId);
            if (!existed) emit(sessionId, "session.created");
            return ok({
              sessionId: session.sessionId,
              lastSeq: session.lastSeq,
            });
          }
          case "session.resume": {
            const sessionId = strParam(params, "sessionId");
            if (sessionId === undefined) return invalidParams("sessionId");
            if (!isKnown(sessionId)) return notFound(sessionId);
            const session = backend.attach({
              sessionId,
              ...(numParam(params, "lastSeq") === undefined
                ? {}
                : { lastSeq: numParam(params, "lastSeq") }),
            });
            const items = params?.["items"];
            if (items !== undefined) {
              if (!Array.isArray(items)) return invalidParams("items");
              if (deps.resumeSession === undefined) return notImplemented();
              await deps.resumeSession({ sessionId, items });
              emit(sessionId, "session.resumed");
              return ok({
                sessionId: session.sessionId,
                lastSeq: session.lastSeq,
                resumedItems: items.length,
              });
            }
            emit(sessionId, "session.resumed");
            return ok({
              sessionId: session.sessionId,
              lastSeq: session.lastSeq,
            });
          }
          case "session.reset":
            return scoped(
              strParam(params, "sessionId"),
              "sessionId",
              () =>
                deps.resetSession?.({
                  sessionId: strParam(params, "sessionId") as string,
                }),
              deps.resetSession !== undefined,
            );
          case "session.fork": {
            const sourceId = strParam(params, "sessionId");
            if (sourceId === undefined) return invalidParams("sessionId");
            if (!isKnown(sourceId)) return notFound(sourceId);
            const newSessionId =
              strParam(params, "newSessionId") ?? createSessionId();
            if (backend.sessions.has(newSessionId))
              return fail(
                SESSION_ERROR_CODES.sessionExists,
                `session already exists: ${newSessionId}`,
                { kind: "session_exists", sessionId: newSessionId },
              );
            const source = backend.attach({ sessionId: sourceId });
            const forked = backend.attach({
              sessionId: newSessionId,
              lastSeq: source.lastSeq,
              mode: source.mode,
            });
            await deps.kernel.start({ sessionId: newSessionId });
            closedSessions.delete(newSessionId);
            emit(newSessionId, "session.forked", { from: sourceId });
            return ok({
              sessionId: forked.sessionId,
              lastSeq: forked.lastSeq,
            });
          }
          case "session.list": {
            const ids = new Set<string>([
              ...deps.kernel.sessionIds(),
              ...backend.sessions.keys(),
            ]);
            return ok({
              sessions: [...ids]
                .filter((sessionId) => !closedSessions.has(sessionId))
                .map((sessionId) => info(sessionId)),
            });
          }
          case "session.close": {
            const sessionId = strParam(params, "sessionId");
            if (sessionId === undefined) return invalidParams("sessionId");
            const closedLastSeq = closedSessions.get(sessionId);
            if (closedLastSeq !== undefined) {
              return ok({ sessionId, lastSeq: closedLastSeq });
            }
            if (!isKnown(sessionId)) {
              return ok({ sessionId, lastSeq: 0 });
            }
            if (deps.closeSession !== undefined) {
              await deps.closeSession({ sessionId });
            }
            const closed = emit(sessionId, "session.closed");
            backend.detach({ sessionId });
            closedSessions.set(sessionId, closed.seq);
            return ok({ sessionId, lastSeq: closed.seq });
          }
          case "turn.submit": {
            const sessionId = strParam(params, "sessionId");
            if (sessionId === undefined) return invalidParams("sessionId");
            const text = strParam(params, "text");
            if (text === undefined) return invalidParams("text");
            if (!isKnown(sessionId)) return notFound(sessionId);
            turnCounter += 1;
            const turnId = strParam(params, "turnId") ?? `turn-${turnCounter}`;
            emit(sessionId, "turn.accepted", { text }, turnId);
            try {
              await deps.kernel.runTurn({ sessionId, text });
            } catch (error) {
              emit(sessionId, "turn.failed", { error: String(error) }, turnId);
              return fail(
                -32603,
                error instanceof Error ? error.message : String(error),
                { kind: "internal_error", sessionId, turnId },
              );
            }
            emit(sessionId, "turn.completed", undefined, turnId);
            return ok({ sessionId, turnId });
          }
          case "turn.interrupt":
            return scoped(
              strParam(params, "sessionId"),
              "sessionId",
              async () => {
                const sessionId = strParam(params, "sessionId") as string; // typed-ok: scoped rejected a missing sessionId before this callback runs
                if (deps.interruptTurn !== undefined) {
                  return deps.interruptTurn({
                    sessionId,
                    ...(strParam(params, "turnId") === undefined
                      ? {}
                      : { turnId: strParam(params, "turnId") }),
                    params: params ?? {},
                  });
                }
                return deps.kernel.interruptTurn?.({ sessionId });
              },
              deps.interruptTurn !== undefined ||
                deps.kernel.interruptTurn !== undefined,
            );
          case "approval.respond": {
            const sessionId = strParam(params, "sessionId");
            if (sessionId === undefined) return invalidParams("sessionId");
            if (deps.respondApproval !== undefined) {
              return scoped(
                sessionId,
                "sessionId",
                () =>
                  deps.respondApproval?.({
                    sessionId,
                    params: params ?? {},
                  }),
                true,
              );
            }
            if (deps.approvalResponder !== undefined) {
              const approvalId = strParam(params, "approvalId");
              if (approvalId === undefined) {
                return invalidParams("approvalId");
              }
              const approved = params?.["approved"];
              if (typeof approved !== "boolean") {
                return invalidParams("approved");
              }
              if (!isKnown(sessionId)) return notFound(sessionId);
              const delivered = deps.approvalResponder.respond(
                approvalId,
                approved,
              );
              if (!delivered) {
                return fail(
                  SESSION_ERROR_CODES.sessionNotFound,
                  `approval not found: ${approvalId}`,
                  { kind: "approval_not_found", approvalId },
                );
              }
              return ok({ sessionId, approvalId, approved, delivered: true });
            }
            return scoped(sessionId, "sessionId", () => undefined, false);
          }
          case "mode.set": {
            const sessionId = strParam(params, "sessionId");
            if (sessionId === undefined) return invalidParams("sessionId");
            const mode = strParam(params, "mode");
            if (mode === undefined) return invalidParams("mode");
            if (deps.setMode !== undefined) {
              return scoped(
                sessionId,
                "sessionId",
                () => deps.setMode?.({ sessionId, mode, params: params ?? {} }),
                true,
              );
            }
            const knownMode = APPROVE_MODES.some(
              (candidate) => candidate === mode,
            );
            if (!knownMode) {
              return invalidParams("mode");
            }
            return scoped(
              sessionId,
              "sessionId",
              () => {
                const session = backend.attach({ sessionId });
                session.mode = mode as SessionProfile["approve"]; // typed-ok: the APPROVE_MODES includes guard above narrows mode
                return { sessionId, mode: session.mode };
              },
              true,
            );
          }
          case "world.query": {
            const sessionId = strParam(params, "sessionId");
            if (sessionId === undefined) return invalidParams("sessionId");
            if (deps.queryWorld !== undefined) {
              return scoped(
                sessionId,
                "sessionId",
                () => deps.queryWorld?.({ sessionId, params: params ?? {} }),
                true,
              );
            }
            if (deps.worldModel !== undefined) {
              const budgetTokens = numParam(params, "budgetTokens");
              if (budgetTokens === undefined) {
                return invalidParams("budgetTokens");
              }
              const goal = strParam(params, "goal");
              return scoped(
                sessionId,
                "sessionId",
                () =>
                  (deps.projectWorld ?? projectWorldModel)({
                    worldModel: deps.worldModel as WorldModel, // typed-ok: presence checked above; the closure loses narrowing
                    ...(goal === undefined ? {} : { goal }),
                    budgetTokens,
                  }),
                true,
              );
            }
            return scoped(sessionId, "sessionId", () => undefined, false);
          }
          case "ledger.get": {
            const sessionId = strParam(params, "sessionId");
            if (sessionId === undefined) return invalidParams("sessionId");
            if (deps.getLedger !== undefined) {
              return scoped(
                sessionId,
                "sessionId",
                () =>
                  deps.getLedger?.({
                    sessionId,
                    params: params ?? {},
                  }),
                true,
              );
            }
            if (deps.ledgerForSession !== undefined) {
              if (!isKnown(sessionId)) return notFound(sessionId);
              const ledger = deps.ledgerForSession(sessionId);
              if (ledger === undefined) {
                return fail(
                  SESSION_ERROR_CODES.sessionNotFound,
                  `ledger not found for session: ${sessionId}`,
                  { kind: "ledger_not_found", sessionId },
                );
              }
              return ok({ sessionId, ledger });
            }
            return scoped(sessionId, "sessionId", () => undefined, false);
          }
          case "checkpoint.restore": {
            const sessionId = strParam(params, "sessionId");
            if (sessionId === undefined) return invalidParams("sessionId");
            if (deps.restoreCheckpoint !== undefined) {
              return scoped(
                sessionId,
                "sessionId",
                () =>
                  deps.restoreCheckpoint?.({
                    sessionId,
                    params: params ?? {},
                  }),
                true,
              );
            }
            if (deps.sessionStore !== undefined) {
              const checkpointId = strParam(params, "checkpointId");
              if (checkpointId === undefined) {
                return invalidParams("checkpointId");
              }
              if (!isKnown(sessionId)) return notFound(sessionId);
              const checkpoint = await deps.sessionStore.load(checkpointId);
              if (checkpoint === null) {
                return fail(
                  SESSION_ERROR_CODES.sessionNotFound,
                  `checkpoint not found: ${checkpointId}`,
                  { kind: "checkpoint_not_found", checkpointId },
                );
              }
              return ok({ sessionId, checkpoint });
            }
            return scoped(sessionId, "sessionId", () => undefined, false);
          }
          case "capabilities.list":
            if (deps.listCapabilities !== undefined) {
              return ok(await deps.listCapabilities({ params: params ?? {} }));
            }
            if (deps.capabilities !== undefined) {
              return ok({ capabilities: deps.capabilities.list() });
            }
            return notImplemented();
          default:
            return fail(-32601, `Method not found: ${request.method}`, {
              kind: "method_not_found",
              method: request.method,
            });
        }
      } catch (error) {
        return fail(
          -32603,
          error instanceof Error ? error.message : String(error),
          { kind: "internal_error", method: request.method },
        );
      }
    },
  };
}
