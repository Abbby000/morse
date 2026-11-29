import { expect, test } from "bun:test";
import { createApprover } from "./approve";

test("approval bridge allows session pattern after allow_session", async () => {
  const answers = ["a", "y"];
  const allowedPatterns = new Set<string>();
  const approver = createApprover({
    yes: false,
    allowedPatterns,
    ask: async () => answers.shift() ?? "n",
  });
  const first = await approver({
    command: "bun test packages/core",
    cwd: "/tmp",
  });
  const second = await approver({
    command: "bun test packages/server",
    cwd: "/tmp",
  });
  expect(first).toBe(true);
  expect(second).toBe(true);
  expect(allowedPatterns.size).toBe(1);
});

test("approval bridge denies when user denies", async () => {
  const approver = createApprover({
    yes: false,
    allowedPatterns: new Set<string>(),
    ask: async () => "n",
  });
  const allowed = await approver({ command: "rm -rf dist", cwd: "/tmp" });
  expect(allowed).toBe(false);
});
