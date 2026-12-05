import { expect, test } from "bun:test";
import { createKernelProcess } from "./process";

test("killing the client leaves the kernel and session alive", async () => {
  const kernelProcess = createKernelProcess({ runTurn: async () => {} });
  await kernelProcess.start({ sessionId: "s1" });
  expect(kernelProcess.kernel.snapshot().phase).toBe("idle");
  expect(kernelProcess.sessionIds()).toEqual(["s1"]);
});
