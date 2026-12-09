/**
 * Async tool scheduler (A5 seed). Conforms to the types in
 * protocols/async-tool.ts: submit returns a handle immediately, completion
 * arrives as events plus the handle's result promise.
 *
 * Scope of this seed: idempotent handles, concurrency classes (serial lane
 * is one-at-a-time; read-only and disjoint-write run immediately), timeout
 * and cancel via AbortSignal. Steering is not implemented yet.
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
};

type Entry = {
  readonly request: AsyncToolRequest;
  readonly handle: AsyncToolHandle;
  readonly controller: AbortController;
  readonly promise: Promise<unknown>;
  readonly resolve: (value: unknown) => void;
  readonly reject: (error: Error) => void;
  readonly steerBox: string[];
  priorityOverride?: number;
  settled: boolean;
  timeout?: ReturnType<typeof setTimeout>;
};

export function createAsyncToolScheduler(deps: {
  readonly run: AsyncToolRunner;
  readonly onEvent?: (event: AsyncToolEvent) => void;
  readonly onSteer?: (record: AsyncToolSteerRecord) => void;
  readonly now?: () => string;
}): AsyncToolScheduler {
  const now = deps.now ?? (() => new Date().toISOString());
  const byId = new Map<string, Entry>();
  const byIdempotencyKey = new Map<string, Entry>();
  const serialQueue: Entry[] = [];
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

  const settle = (entry: Entry): void => {
    entry.settled = true;
    if (entry.timeout !== undefined) clearTimeout(entry.timeout);
  };

  const fail = (entry: Entry, message: string): void => {
    if (entry.settled) return;
    settle(entry);
    entry.handle.status = "failed";
    emit(entry, "tool.failed", { error: message });
    entry.reject(new Error(message));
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
    void start(next).finally(() => {
      serialRunning = false;
      pumpSerial();
    });
  };

  const start = async (entry: Entry): Promise<void> => {
    entry.handle.status = "running";
    emit(entry, "tool.started");
    entry.timeout = setTimeout(() => {
      entry.controller.abort();
      fail(entry, `async tool timed out after ${entry.request.timeoutMs}ms`);
    }, entry.request.timeoutMs);
    try {
      const value = await deps.run(entry.request, {
        signal: entry.controller.signal,
        drainSteer: () => entry.steerBox.splice(0),
      });
      if (entry.settled) return;
      settle(entry);
      entry.handle.status = "completed";
      emit(entry, "tool.completed", { result: value });
      entry.resolve(value);
    } catch (error) {
      if (entry.settled) return;
      const message = error instanceof Error ? error.message : String(error);
      if (entry.controller.signal.aborted) {
        settle(entry);
        entry.handle.status = "cancelled";
        emit(entry, "tool.cancelled");
        entry.reject(new Error("async tool cancelled"));
        return;
      }
      fail(entry, message);
    }
  };

  function steerEntry(
    entry: Entry,
    message: string,
    opts?: { priority?: number },
  ): boolean {
    if (entry.settled || message.trim() === "") return false;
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

  const submit = (request: AsyncToolRequest): AsyncToolHandle => {
    const existing = byIdempotencyKey.get(request.idempotencyKey);
    if (existing !== undefined) return existing.handle;

    let resolve!: (value: unknown) => void;
    let reject!: (error: Error) => void;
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
      steer: () => false,
      cancel: () => false,
    };
    const entry: Entry = {
      request,
      handle,
      controller: new AbortController(),
      promise: resultPromise,
      resolve,
      reject,
      steerBox: [],
      settled: false,
    };
    handle.steer = (message, opts) => steerEntry(entry, message, opts);
    handle.cancel = () => cancel(request.id);
    byId.set(request.id, entry);
    byIdempotencyKey.set(request.idempotencyKey, entry);
    emit(entry, "tool.queued");

    const validation = validateAsyncToolRequest(request);
    if (!validation.ok) {
      fail(entry, validation.message);
      return handle;
    }

    if (request.concurrencyClass === "serial") {
      serialQueue.push(entry);
      pumpSerial();
    } else {
      void start(entry);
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

  const markCancelled = (entry: Entry): void => {
    entry.controller.abort();
    settle(entry);
    entry.handle.status = "cancelled";
    emit(entry, "tool.cancelled");
    entry.reject(new Error("async tool cancelled"));
  };

  const cancel = (id: string): boolean => {
    const entry = byId.get(id);
    if (entry === undefined || entry.settled) return false;
    if (entry.handle.status === "queued") {
      const index = serialQueue.indexOf(entry);
      if (index >= 0) serialQueue.splice(index, 1);
    }
    markCancelled(entry);
    return true;
  };

  const steer = (
    id: string,
    message: string,
    opts?: { priority?: number },
  ): boolean => {
    const entry = byId.get(id);
    return entry === undefined ? false : steerEntry(entry, message, opts);
  };

  return { submit, result, cancel, steer };
}
