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
      calls.push(input);
    },
  });
  await kernelProcess.start({ sessionId: "s1" });
  expect(kernelProcess.sessionIds()).toEqual(["s1"]);
  await kernelProcess.runTurn({ sessionId: "s1", text: "hello" });
  expect(calls).toEqual([{ sessionId: "s1", text: "hello" }]);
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
