/**
 * Async tool scheduler (A5 seed). Conforms to the types in
 * protocols/async-tool.ts: submit returns a handle immediately, completion
 * arrives as events plus the handle's result promise.
 *
 * Scope of this seed: idempotent handles, concurrency classes (serial lane
 * is one-at-a-time; read-only and disjoint-write run immediately), timeout
 * and cancel via AbortSignal, steer mailbox applied at safe points.
 */
import {
  validateAsyncToolRequest,
  type AsyncToolEvent,
  type AsyncToolRequest,
} from "../../protocols/async-tool";

export type AsyncToolHandle = {
  readonly id: string;
  readonly idempotencyKey: string;
  status: "queued" | "running" | "completed" | "failed" | "cancelled";
  /**
   * Queue a steer message for this call. Applies at safe points only:
   * drained by the runner via ctx.drainSteer() between its own rounds,
   * or seen at start when queued. Never interrupts mid-call.
   * Returns false for unknown/settled ids or empty messages.
   */
  steer(message: string, opts?: { priority?: number }): boolean;
  /** Cancel this call. See scheduler.cancel. */
  cancel(): boolean;
  /** Take pending steer messages (host safe point between calls). */
  drainSteer(): readonly string[];
};

/** Ledger record emitted for every accepted steer (host persists). */
export type AsyncToolSteerRecord = {
  readonly id: string;
  readonly idempotencyKey: string;
  readonly message: string;
  readonly ts: string;
};

export type AsyncToolRunner = (
  request: AsyncToolRequest,
  ctx: {
    readonly signal: AbortSignal;
    /** Take pending steer messages in order; clears the mailbox. */
    drainSteer(): readonly string[];
  },
) => Promise<unknown>;

export type AsyncToolScheduler = {
  submit(request: AsyncToolRequest): AsyncToolHandle;
  result(id: string): Promise<unknown>;
  cancel(id: string): boolean;
  /** Queue a steer message; see AsyncToolHandle.steer. */
  steer(id: string, message: string, opts?: { priority?: number }): boolean;
  /** Take pending steer messages for a call; unknown ids drain empty. */
  drainSteer(id: string): readonly string[];
};

type Entry = {
  readonly request: AsyncToolRequest;
  readonly handle: AsyncToolHandle;
  readonly controller: AbortController;
  readonly promise: Promise<unknown>;
  readonly resolve: (value: unknown) => void;
  readonly reject: (error: Error) => void;
  readonly steerBox: string[];
  readonly entityIds: readonly string[];
  priorityOverride?: number;
  settled: boolean;
  timeout?: ReturnType<typeof setTimeout>;
};

export function createAsyncToolScheduler(deps: {
  readonly run: AsyncToolRunner;
  readonly onEvent?: (event: AsyncToolEvent) => void;
  readonly onSteer?: (record: AsyncToolSteerRecord) => void;
  readonly now?: () => string;
  /**
   * Backpressure cap on queued (not yet started) calls. Submissions beyond
   * the cap fail fast with a typed retryable error instead of queueing.
   */
  readonly maxQueued?: number;
  /**
   * Entity ids a request touches, for disjoint-write admission: parallel
   * only when entity sets do not overlap. Absent means no overlap checks.
   */
  readonly entityIdsOf?: (request: AsyncToolRequest) => readonly string[];
}): AsyncToolScheduler {
  if (
    deps.maxQueued !== undefined &&
    (!Number.isInteger(deps.maxQueued) || deps.maxQueued < 0)
  ) {
    throw new Error("maxQueued must be a non-negative integer");
  }
  const now = deps.now ?? (() => new Date().toISOString());
  const byId = new Map<string, Entry>();
  const byIdempotencyKey = new Map<string, Entry>();
  const serialQueue: Entry[] = [];
  const pendingDisjoint: Entry[] = [];
  const runningDisjoint = new Set<Entry>();
  let serialRunning = false;

  const emit = (
    entry: Entry,
    kind: AsyncToolEvent["kind"],
    data?: Readonly<Record<string, unknown>>,
  ): void => {
    deps.onEvent?.({
      kind,
      id: entry.request.id,
      idempotencyKey: entry.request.idempotencyKey,
      ts: now(),
      ...(data === undefined ? {} : { data }),
    });
  };

  const settle = (id: string): void => {
    const entry = byId.get(id);
    if (entry === undefined) return;
    entry.settled = true;
    if (entry.timeout !== undefined) clearTimeout(entry.timeout);
  };

  const fail = (id: string, message: string): void => {
    const entry = byId.get(id);
    if (entry === undefined || entry.settled) return;
    settle(id);
    entry.handle.status = "failed";
    emit(entry, "tool.failed", { error: message });
    entry.reject(new Error(message));
  };

  const overlapsRunningDisjoint = (entry: Entry): boolean => {
    if (entry.entityIds.length === 0) return false;
    const mine = new Set(entry.entityIds);
    for (const running of runningDisjoint) {
      if (running.entityIds.some((id) => mine.has(id))) return true;
    }
    return false;
  };

  const queueFull = (): boolean =>
    deps.maxQueued !== undefined &&
    serialQueue.length + pendingDisjoint.length >= deps.maxQueued;

  const failQueueFull = (id: string): void => {
    const entry = byId.get(id);
    if (entry === undefined) return;
    settle(id);
    entry.handle.status = "failed";
    emit(entry, "tool.failed", {
      error: "queue full: try again later",
      retryable: true,
    });
    entry.reject(new Error("queue full: try again later"));
  };

  const pumpDisjoint = (): void => {
    pendingDisjoint.sort(
      (a, b) =>
        (b.priorityOverride ?? b.request.priority ?? 0) -
        (a.priorityOverride ?? a.request.priority ?? 0),
    );
    for (let i = pendingDisjoint.length - 1; i >= 0; i--) {
      const candidate = pendingDisjoint[i];
      if (candidate === undefined) continue;
      if (!overlapsRunningDisjoint(candidate)) {
        pendingDisjoint.splice(i, 1);
        void start(candidate.request.id);
      }
    }
  };

  const start = async (id: string): Promise<void> => {
    const entry = byId.get(id);
    if (entry === undefined) return;
    if (entry.request.concurrencyClass === "disjoint-write") {
      runningDisjoint.add(entry);
    }
    entry.handle.status = "running";
    emit(entry, "tool.started");
    entry.timeout = setTimeout(() => {
      entry.controller.abort();
      fail(id, `async tool timed out after ${entry.request.timeoutMs}ms`);
    }, entry.request.timeoutMs);
    try {
      const value = await deps.run(entry.request, {
        signal: entry.controller.signal,
        drainSteer: () => entry.steerBox.splice(0),
      });
      if (entry.settled) return;
      settle(id);
      entry.handle.status = "completed";
      emit(entry, "tool.completed", { result: value });
      entry.resolve(value);
    } catch (error) {
      if (entry.settled) return;
      const message = error instanceof Error ? error.message : String(error);
      if (entry.controller.signal.aborted) {
        settle(id);
        entry.handle.status = "cancelled";
        emit(entry, "tool.cancelled");
        entry.reject(new Error("async tool cancelled"));
        return;
      }
      fail(id, message);
    } finally {
      if (entry.request.concurrencyClass === "disjoint-write") {
        runningDisjoint.delete(entry);
        pumpDisjoint();
      }
    }
  };

  const pumpSerial = (): void => {
    if (serialRunning) return;
    serialQueue.sort(
      (a, b) =>
        (b.priorityOverride ?? b.request.priority ?? 0) -
        (a.priorityOverride ?? a.request.priority ?? 0),
    );
    const next = serialQueue.shift();
    if (next === undefined) return;
    serialRunning = true;
    void start(next.request.id).finally(() => {
      serialRunning = false;
      pumpSerial();
    });
  };

  function steerEntry(
    id: string,
    message: string,
    opts?: { priority?: number },
  ): boolean {
    const entry = byId.get(id);
    if (entry === undefined || entry.settled || message.trim() === "") {
      return false;
    }
    entry.steerBox.push(message);
    if (entry.handle.status === "queued" && opts?.priority !== undefined) {
      entry.priorityOverride = opts.priority;
    }
    deps.onSteer?.({
      id: entry.request.id,
      idempotencyKey: entry.request.idempotencyKey,
      message,
      ts: now(),
    });
    return true;
  }

  const markCancelled = (id: string): void => {
    const entry = byId.get(id);
    if (entry === undefined) return;
    entry.controller.abort();
    settle(id);
    entry.handle.status = "cancelled";
    emit(entry, "tool.cancelled");
    entry.reject(new Error("async tool cancelled"));
  };

  const cancel = (id: string): boolean => {
    const entry = byId.get(id);
    if (entry === undefined || entry.settled) return false;
    if (entry.handle.status === "queued") {
      const serialIndex = serialQueue.indexOf(entry);
      if (serialIndex >= 0) serialQueue.splice(serialIndex, 1);
      const disjointIndex = pendingDisjoint.indexOf(entry);
      if (disjointIndex >= 0) pendingDisjoint.splice(disjointIndex, 1);
    }
    markCancelled(id);
    return true;
  };

  const submit = (request: AsyncToolRequest): AsyncToolHandle => {
    const byExistingId = byId.get(request.id);
    if (byExistingId !== undefined) return byExistingId.handle;
    const existing = byIdempotencyKey.get(request.idempotencyKey);
    if (existing !== undefined) return existing.handle;

    let resolve!: (value: unknown) => void; // typed-ok: promise executor below assigns synchronously
    let reject!: (error: Error) => void; // typed-ok: promise executor below assigns synchronously
    const resultPromise = new Promise<unknown>((res, rej) => {
      resolve = res;
      reject = rej;
    });
    // Consumers may ignore result(); avoid unhandled-rejection noise.
    resultPromise.catch(() => {});

    const handle: AsyncToolHandle = {
      id: request.id,
      idempotencyKey: request.idempotencyKey,
      status: "queued",
      steer: (message, opts) => steerEntry(request.id, message, opts),
      cancel: () => cancel(request.id),
      drainSteer: () => drainSteer(request.id),
    };
    const entry: Entry = {
      request,
      handle,
      controller: new AbortController(),
      promise: resultPromise,
      resolve,
      reject,
      steerBox: [],
      entityIds: deps.entityIdsOf?.(request) ?? [],
      settled: false,
    };
    byId.set(request.id, entry);
    byIdempotencyKey.set(request.idempotencyKey, entry);
    emit(entry, "tool.queued");

    const validation = validateAsyncToolRequest(request);
    if (!validation.ok) {
      fail(request.id, validation.message);
      return handle;
    }

    if (request.concurrencyClass === "serial") {
      if (serialRunning && queueFull()) {
        failQueueFull(request.id);
        return handle;
      }
      serialQueue.push(entry);
      pumpSerial();
    } else if (
      request.concurrencyClass === "disjoint-write" &&
      overlapsRunningDisjoint(entry)
    ) {
      if (queueFull()) {
        failQueueFull(request.id);
        return handle;
      }
      pendingDisjoint.push(entry);
    } else {
      void start(request.id);
    }
    return handle;
  };

  const result = (id: string): Promise<unknown> => {
    const entry = byId.get(id);
    if (entry === undefined) {
      return Promise.reject(new Error(`unknown async tool id "${id}"`));
    }
    return entry.promise;
  };

  const drainSteer = (id: string): readonly string[] =>
    byId.get(id)?.steerBox.splice(0) ?? [];

  const steer = (
    id: string,
    message: string,
    opts?: { priority?: number },
  ): boolean => steerEntry(id, message, opts);

  return { submit, result, cancel, steer, drainSteer };
}
