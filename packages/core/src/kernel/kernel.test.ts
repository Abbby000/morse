import { expect, test } from "bun:test";
import { createKernel } from "./";

test("a run moves through tool calls to done", () => {
  const kernel = createKernel();
  kernel.transition({ kind: "start" });
  kernel.transition({ kind: "tool_call" });
  expect(kernel.snapshot().phase).toBe("awaiting_tool");
  kernel.transition({ kind: "tool_result" });
  expect(kernel.snapshot().phase).toBe("running");
  kernel.transition({ kind: "finish" });
  expect(kernel.snapshot().phase).toBe("done");
});

test("a second start restarts a completed run and counts a new turn", () => {
  const kernel = createKernel();
  kernel.transition({ kind: "start" });
  kernel.transition({ kind: "finish" });
  kernel.transition({ kind: "start" });
  expect(kernel.snapshot()).toEqual({
    phase: "running",
    turns: 2,
    pendingTools: 0,
  });
});

test("a tool result without an open call is ignored", () => {
  const kernel = createKernel();
  kernel.transition({ kind: "start" });
  kernel.transition({ kind: "tool_result" });
  expect(kernel.snapshot().phase).toBe("running");
});
