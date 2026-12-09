import { describe, expect, test } from "bun:test";
import type {
  AsyncToolEvent,
  AsyncToolRequest,
} from "../../protocols/async-tool";
import {
  createAsyncToolScheduler,
  type AsyncToolHandle,
  type AsyncToolRunner,
  type AsyncToolScheduler,
  type AsyncToolSteerRecord,
} from "./scheduler";

const baseRequest = (
  overrides: Partial<AsyncToolRequest> = {},
): AsyncToolRequest => ({
  id: "call-1",
  idempotencyKey: "key-1",
  toolName: "read",
  args: { path: "src/a.ts" },
  concurrencyClass: "read-only",
  timeoutMs: 1000,
  ...overrides,
});

function collect() {
  const events: AsyncToolEvent[] = [];
  return {
    events,
    onEvent: (event: AsyncToolEvent) => {
      events.push(event);
    },
  };
}

describe("createAsyncToolScheduler", () => {
  test("happy path emits queued, started, completed and resolves the result", async () => {
    const { events, onEvent } = collect();
    const scheduler: AsyncToolScheduler = createAsyncToolScheduler({
      run: async () => ({ lines: 3 }),
      onEvent,
      now: () => "2026-12-09T00:00:00.000Z",
    });
    const handle: AsyncToolHandle = scheduler.submit(baseRequest());
    // Non-serial classes start synchronously; queued is proven by the event.
    expect(handle.status).toBe("running");
    expect(events[0]?.kind).toBe("tool.queued");
    const value = await scheduler.result("call-1");
    expect(value).toEqual({ lines: 3 });
    expect(handle.status).toBe("completed");
    expect(events.map((e) => e.kind)).toEqual([
      "tool.queued",
      "tool.started",
      "tool.completed",
    ]);
    expect(events[2]?.data).toEqual({ result: { lines: 3 } });
  });

  test("same idempotency key returns the same handle and runs once", async () => {
    let runs = 0;
    const scheduler = createAsyncToolScheduler({
      run: async () => {
        runs += 1;
        return "done";
      },
    });
    const first = scheduler.submit(baseRequest());
    const second = scheduler.submit(
      baseRequest({ id: "call-2" }),
    );
    expect(second).toBe(first);
    expect(await scheduler.result("call-1")).toBe("done");
    expect(runs).toBe(1);
  });

  test("serial class runs one at a time; read-only runs in parallel", async () => {
    const makeGateRunner = () => {
      let active = 0;
      let maxActive = 0;
      const run: AsyncToolRunner = async () => {
        active += 1;
        maxActive = Math.max(maxActive, active);
        await Bun.sleep(15);
        active -= 1;
        return "ok";
      };
      return { run, maxActive: () => maxActive };
    };

    const serial = makeGateRunner();
    const serialScheduler = createAsyncToolScheduler({ run: serial.run });
    serialScheduler.submit(
      baseRequest({ id: "s1", idempotencyKey: "k-s1", concurrencyClass: "serial" }),
    );
    serialScheduler.submit(
      baseRequest({ id: "s2", idempotencyKey: "k-s2", concurrencyClass: "serial" }),
    );
    await serialScheduler.result("s1");
    await serialScheduler.result("s2");
    expect(serial.maxActive()).toBe(1);

    const parallel = makeGateRunner();
    const parallelScheduler = createAsyncToolScheduler({ run: parallel.run });
    parallelScheduler.submit(
      baseRequest({ id: "r1", idempotencyKey: "k-r1" }),
    );
    parallelScheduler.submit(
      baseRequest({ id: "r2", idempotencyKey: "k-r2" }),
    );
    await parallelScheduler.result("r1");
    await parallelScheduler.result("r2");
    expect(parallel.maxActive()).toBe(2);
  });

  test("cancel aborts the signal, emits cancelled, and rejects the result", async () => {
    const { events, onEvent } = collect();
    const scheduler = createAsyncToolScheduler({
      run: (_request, { signal }) =>
        new Promise((_resolve, reject) => {
          signal.addEventListener("abort", () =>
            reject(new Error("runner saw abort")),
          );
        }),
      onEvent,
    });
    const handle = scheduler.submit(baseRequest());
    expect(scheduler.cancel("call-1")).toBe(true);
    expect(scheduler.cancel("call-1")).toBe(false);
    expect(scheduler.cancel("nope")).toBe(false);
    await expect(scheduler.result("call-1")).rejects.toThrow(
      "async tool cancelled",
    );
    expect(handle.status).toBe("cancelled");
    expect(events.map((e) => e.kind)).toContain("tool.cancelled");
  });

  test("timeout fails the handle even when the runner ignores the signal", async () => {
    const scheduler = createAsyncToolScheduler({
      run: () => Bun.sleep(200).then(() => "late"),
    });
    const handle = scheduler.submit(baseRequest({ timeoutMs: 10 }));
    await expect(scheduler.result("call-1")).rejects.toThrow(/timed out/);
    expect(handle.status).toBe("failed");
  });

  test("invalid request fails without running the tool", async () => {
    let runs = 0;
    const scheduler = createAsyncToolScheduler({
      run: async () => {
        runs += 1;
        return "nope";
      },
    });
    const handle = scheduler.submit(
      baseRequest({ toolName: "" }),
    );
    await expect(scheduler.result("call-1")).rejects.toThrow(
      "toolName must be a non-empty string",
    );
    expect(handle.status).toBe("failed");
    expect(runs).toBe(0);
  });

  test("runner errors surface as failed with the runner message", async () => {
    const scheduler = createAsyncToolScheduler({
      run: async () => {
        throw new Error("disk exploded");
      },
    });
    scheduler.submit(baseRequest());
    await expect(scheduler.result("call-1")).rejects.toThrow(
      "disk exploded",
    );
  });

  test("steer on a queued serial call reprioritizes and is drained at start", async () => {
    const order: string[] = [];
    let releaseFirst!: () => void;
    const firstGate = new Promise<void>((resolve) => {
      releaseFirst = resolve;
    });
    const scheduler = createAsyncToolScheduler({
      run: async (request, ctx) => {
        order.push(request.id);
        if (request.id === "blocker") await firstGate;
        if (request.id === "fast") {
          expect(ctx.drainSteer()).toEqual(["go first"]);
        }
        return "ok";
      },
    });
    scheduler.submit(
      baseRequest({
        id: "blocker",
        idempotencyKey: "k-blocker",
        concurrencyClass: "serial",
      }),
    );
    const slow = scheduler.submit(
      baseRequest({
        id: "slow",
        idempotencyKey: "k-slow",
        concurrencyClass: "serial",
      }),
    );
    const fast = scheduler.submit(
      baseRequest({
        id: "fast",
        idempotencyKey: "k-fast",
        concurrencyClass: "serial",
      }),
    );
    expect(fast.steer("go first", { priority: 10 })).toBe(true);
    expect(slow.steer("")).toBe(false);
    releaseFirst();
    await scheduler.result("blocker");
    await scheduler.result("fast");
    await scheduler.result("slow");
    expect(order).toEqual(["blocker", "fast", "slow"]);
  });

  test("steer while running is deferred until the runner drains, and ledgered", async () => {
    const steered: AsyncToolSteerRecord[] = [];
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    let drainedAtSafePoint: readonly string[] = [];
    const scheduler = createAsyncToolScheduler({
      run: async (_request, ctx) => {
        await gate;
        drainedAtSafePoint = ctx.drainSteer();
        return ctx.drainSteer();
      },
      onSteer: (record) => {
        steered.push(record);
      },
    });
    const handle = scheduler.submit(baseRequest());
    expect(handle.steer("stop that, do this instead")).toBe(true);
    expect(handle.status).toBe("running");
    release();
    await scheduler.result("call-1");
    expect(drainedAtSafePoint).toEqual(["stop that, do this instead"]);
    expect(steered).toHaveLength(1);
    expect(steered[0]).toMatchObject({
      id: "call-1",
      message: "stop that, do this instead",
    });
    // Settled handles refuse further steering.
    expect(handle.steer("too late")).toBe(false);
    expect(scheduler.steer("nope", "hello")).toBe(false);
  });
});
