import { expect, test } from "bun:test";
import { createKernelProcess } from "./process";

test("killing the client leaves the kernel and session alive", async () => {
  const kernelProcess = createKernelProcess({ runTurn: async () => {} });
  await kernelProcess.start({ sessionId: "s1" });
  expect(kernelProcess.kernel.snapshot().phase).toBe("idle");
  expect(kernelProcess.sessionIds()).toEqual(["s1"]);
});

test("runTurn dispatches to the injected runTurn exactly once", async () => {
  const calls: { sessionId: string; text: string }[] = [];
  const kernelProcess = createKernelProcess({
    runTurn: async (input) => {
      calls.push({ sessionId: input.sessionId, text: input.text });
      expect(input.signal).toBeInstanceOf(AbortSignal);
    },
  });
  await kernelProcess.start({ sessionId: "s1" });
  expect(kernelProcess.sessionIds()).toEqual(["s1"]);
  await kernelProcess.runTurn({ sessionId: "s1", text: "hello" });
  expect(calls).toEqual([{ sessionId: "s1", text: "hello" }]);
});

test("interruptTurn aborts the in-flight runTurn signal", async () => {
  let captured: AbortSignal | undefined;
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const kernelProcess = createKernelProcess({
    runTurn: async (input) => {
      captured = input.signal;
      await gate;
    },
  });
  await kernelProcess.start({ sessionId: "s1" });
  const running = kernelProcess.runTurn({ sessionId: "s1", text: "long" });
  expect(captured).toBeInstanceOf(AbortSignal);
  expect(captured!.aborted).toBe(false);
  await kernelProcess.interruptTurn({ sessionId: "s1" });
  expect(captured!.aborted).toBe(true);
  release();
  await running;
});

test("interruptTurn for an unknown or idle session is a no-op", async () => {
  const kernelProcess = createKernelProcess({ runTurn: async () => {} });
  await kernelProcess.start({ sessionId: "s1" });
  await kernelProcess.interruptTurn({ sessionId: "nope" });
  await kernelProcess.interruptTurn({ sessionId: "s1" });
});

test("stop aborts in-flight turns and clears sessions", async () => {
  let captured: AbortSignal | undefined;
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const kernelProcess = createKernelProcess({
    runTurn: async (input) => {
      captured = input.signal;
      await gate;
    },
  });
  await kernelProcess.start({ sessionId: "s1" });
  const running = kernelProcess.runTurn({ sessionId: "s1", text: "long" });
  expect(captured).toBeInstanceOf(AbortSignal);
  expect(captured!.aborted).toBe(false);
  await kernelProcess.stop();
  expect(captured!.aborted).toBe(true);
  expect(kernelProcess.sessionIds()).toEqual([]);
  release();
  await running;
});

test("runTurn propagates errors from the injected runTurn", async () => {
  const kernelProcess = createKernelProcess({
    runTurn: async () => {
      throw new Error("boom");
    },
  });
  await kernelProcess.start({ sessionId: "s1" });
  await expect(
    kernelProcess.runTurn({ sessionId: "s1", text: "hello" }),
  ).rejects.toThrow("boom");
});

test("start is idempotent and interrupt after stop is a no-op", async () => {
  const kernelProcess = createKernelProcess({ runTurn: async () => {} });
  await kernelProcess.start({ sessionId: "s1" });
  await kernelProcess.start({ sessionId: "s1" });
  expect(kernelProcess.sessionIds()).toEqual(["s1"]);
  await kernelProcess.stop();
  await kernelProcess.interruptTurn({ sessionId: "s1" });
  expect(kernelProcess.sessionIds()).toEqual([]);
});

test("runTurn for an unknown session rejects without dispatching", async () => {
  let dispatches = 0;
  const kernelProcess = createKernelProcess({
    runTurn: async () => {
      dispatches += 1;
    },
  });
  await expect(
    kernelProcess.runTurn({ sessionId: "nope", text: "hello" }),
  ).rejects.toThrow('unknown session "nope"');
  expect(dispatches).toBe(0);
});

test("a second concurrent turn for the same session is rejected", async () => {
  let releaseFirst!: () => void;
  const gate = new Promise<void>((resolve) => {
    releaseFirst = resolve;
  });
  let dispatches = 0;
  const kernelProcess = createKernelProcess({
    runTurn: async () => {
      dispatches += 1;
      await gate;
    },
  });
  await kernelProcess.start({ sessionId: "s1" });
  const first = kernelProcess.runTurn({ sessionId: "s1", text: "first" });
  await expect(
    kernelProcess.runTurn({ sessionId: "s1", text: "second" }),
  ).rejects.toThrow('session "s1" already has a turn running');
  expect(dispatches).toBe(1);
  releaseFirst();
  await first;
  await kernelProcess.runTurn({ sessionId: "s1", text: "third" });
  expect(dispatches).toBe(2);
});

test("kernel phase tracks turn lifecycle: running during, done after", async () => {
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const kernelProcess = createKernelProcess({
    runTurn: async () => {
      await gate;
    },
  });
  await kernelProcess.start({ sessionId: "s1" });
  expect(kernelProcess.kernel.snapshot()).toMatchObject({
    phase: "idle",
    turns: 0,
  });
  const running = kernelProcess.runTurn({ sessionId: "s1", text: "long" });
  expect(kernelProcess.kernel.snapshot()).toMatchObject({
    phase: "running",
    turns: 1,
  });
  release();
  await running;
  expect(kernelProcess.kernel.snapshot()).toMatchObject({
    phase: "done",
    turns: 1,
  });
  await kernelProcess.runTurn({ sessionId: "s1", text: "again" });
  expect(kernelProcess.kernel.snapshot()).toMatchObject({
    phase: "done",
    turns: 2,
  });
});

test("kernel phase ends done on interrupt and on runner error", async () => {
  const interrupted = createKernelProcess({
    runTurn: async ({ signal }) => {
      await new Promise<void>((resolve) => {
        signal.addEventListener("abort", () => resolve());
      });
      if (signal.aborted) throw new Error("aborted");
    },
  });
  await interrupted.start({ sessionId: "s1" });
  const running = interrupted.runTurn({ sessionId: "s1", text: "long" });
  await interrupted.interruptTurn({ sessionId: "s1" });
  await expect(running).rejects.toThrow("aborted");
  expect(interrupted.kernel.snapshot().phase).toBe("done");

  const failing = createKernelProcess({
    runTurn: async () => {
      throw new Error("boom");
    },
  });
  await failing.start({ sessionId: "s1" });
  await expect(failing.runTurn({ sessionId: "s1", text: "x" })).rejects.toThrow(
    "boom",
  );
  expect(failing.kernel.snapshot()).toMatchObject({
    phase: "done",
    turns: 1,
  });
});

test("closeSession removes the session and aborts its running turn", async () => {
  let captured: AbortSignal | undefined;
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const kernelProcess = createKernelProcess({
    runTurn: async (input) => {
      captured = input.signal;
      await gate;
    },
  });
  await kernelProcess.start({ sessionId: "s1" });
  const running = kernelProcess.runTurn({ sessionId: "s1", text: "long" });
  expect(captured!.aborted).toBe(false);
  await kernelProcess.closeSession!({ sessionId: "s1" });
  expect(captured!.aborted).toBe(true);
  expect(kernelProcess.sessionIds()).toEqual([]);
  release();
  await running;
  await kernelProcess.start({ sessionId: "s1" });
  await kernelProcess.runTurn({ sessionId: "s1", text: "again" });
  expect(kernelProcess.sessionIds()).toEqual(["s1"]);
});

test("closeSession for unknown and already closed sessions is a no-op", async () => {
  const kernelProcess = createKernelProcess({ runTurn: async () => {} });
  await kernelProcess.closeSession!({ sessionId: "nope" });
  await kernelProcess.start({ sessionId: "s1" });
  await kernelProcess.closeSession!({ sessionId: "s1" });
  await kernelProcess.closeSession!({ sessionId: "s1" });
  expect(kernelProcess.sessionIds()).toEqual([]);
});

test("start after stop re-registers the session and dispatches turns", async () => {
  const calls: string[] = [];
  const kernelProcess = createKernelProcess({
    runTurn: async ({ sessionId }) => {
      calls.push(sessionId);
    },
  });
  await kernelProcess.start({ sessionId: "s1" });
  await kernelProcess.runTurn({ sessionId: "s1", text: "a" });
  await kernelProcess.stop();
  expect(kernelProcess.sessionIds()).toEqual([]);
  await kernelProcess.start({ sessionId: "s1" });
  await kernelProcess.runTurn({ sessionId: "s1", text: "b" });
  expect(calls).toEqual(["s1", "s1"]);
  expect(kernelProcess.sessionIds()).toEqual(["s1"]);
});
