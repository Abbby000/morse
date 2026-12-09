import type { SessionEvent } from "../contract";

export type ViewItem = {
  readonly id: string;
  readonly type: string;
  readonly placeholder: boolean;
  readonly firstSeq: number;
  readonly seq: number;
  readonly ts: string;
  readonly turnId?: string | undefined;
  readonly text: string;
  readonly data?: Readonly<Record<string, unknown>> | undefined;
};

// Normalized view state. `lastSeq` is 0 before any event applies.
// Seqs are positive; the first event in a session is seq 1.
export type ClientState = {
  readonly lastSeq: number;
  readonly itemsById: Readonly<Record<string, ViewItem>>;
  readonly order: readonly string[];
};

export const KNOWN_SESSION_EVENT_TYPES = [
  "session.created",
  "session.resumed",
  "session.closed",
  "session.crashed",
  "session.recovered",
  "turn.started",
  "turn.finished",
  "turn.interrupted",
  "turn.failed",
  "message.user",
  "message.assistant",
  "message.delta",
  "message.final",
  "tool.call",
  "tool.started",
  "tool.progress",
  "tool.result",
  "tool.error",
  "tool.handle",
  "approval.requested",
  "approval.resolved",
  "approval.revoked",
  "approval.expired",
  "policy.decision",
  "policy.denial",
  "policy.ceiling-changed",
  "checkpoint.created",
  "checkpoint.restored",
  "checkpoint.pruned",
  "claim.recorded",
  "claim.resolved",
  "claim.stale",
  "evidence.recorded",
  "compaction.planned",
  "compaction.applied",
  "usage.recorded",
  "link.created",
  "link.presence",
  "link.revoked",
  "link.delegated",
  "steer.queued",
  "steer.applied",
  "steer.dropped",
] as const;

const KNOWN_EVENT_TYPES: ReadonlySet<string> = new Set(
  KNOWN_SESSION_EVENT_TYPES,
);

export function isKnownSessionEventType(type: string): boolean {
  return KNOWN_EVENT_TYPES.has(type);
}

export function initialClientState(): ClientState {
  return { lastSeq: 0, itemsById: {}, order: [] };
}

function textFrom(event: SessionEvent, previous: string): string {
  const text = event.data?.["text"];
  if (typeof text !== "string") return previous;
  return event.type === "message.delta" ? previous + text : text;
}

/** Retained view items per client. Matches the terminal reducer cap. */
export const MAX_CLIENT_ITEMS = 1000;

// Pure fold. An event at or below `lastSeq` is a duplicate or stale
// delivery and returns the same state. Unknown types never throw.
// They fold into placeholder items the surface can render as-is.
// Items past the retention cap drop from the front. lastSeq never
// moves backward, so dropped history cannot re-enter as duplicates.
export function reduceClientState(
  state: ClientState,
  event: SessionEvent,
): ClientState {
  if (event.seq <= state.lastSeq) return state;
  const id = event.itemId ?? `seq:${event.seq}`;
  const existing = state.itemsById[id];
  const item: ViewItem = {
    id,
    type: event.type,
    placeholder: !isKnownSessionEventType(event.type),
    firstSeq: existing?.firstSeq ?? event.seq,
    seq: event.seq,
    ts: event.ts,
    turnId: event.turnId ?? existing?.turnId,
    text: textFrom(event, existing?.text ?? ""),
    data: event.data ?? existing?.data,
  };
  const order = existing === undefined ? [...state.order, id] : state.order;
  const itemsById: Record<string, ViewItem> = {
    ...state.itemsById,
    [id]: item,
  };
  let retainedOrder = order;
  if (order.length > MAX_CLIENT_ITEMS) {
    retainedOrder = order.slice(-MAX_CLIENT_ITEMS);
    const retained = new Set(retainedOrder);
    for (const key of Object.keys(itemsById)) {
      if (!retained.has(key)) delete itemsById[key];
    }
  }
  return {
    lastSeq: event.seq,
    itemsById,
    order: retainedOrder,
  };
}
