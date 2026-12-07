import { expect, test } from "bun:test";
import { runFaultScenario, type FaultKind } from "./fault-injection.ts";

const FAULTS: readonly FaultKind[] = [
  "provider_error",
  "tool_error",
  "checkpoint_save_error",
  "write_error",
  "malformed_call",
  "ledger_write_error",
];

test("every injected fault fails closed with no completion claim", async () => {
  for (const fault of FAULTS) {
    const outcome = await runFaultScenario(fault);
    expect(outcome.verification).not.toBe("verified");
    expect(outcome.targetContent).toBe("alpha\n");
  }
});

test("a provider failure surfaces as that error and no result", async () => {
  const outcome = await runFaultScenario("provider_error");

  expect(outcome.error).toContain("provider exploded");
  expect(outcome.stopReason).toBeUndefined();
});

test("a tool failure is handed back to the model and refutes the claim", async () => {
  const outcome = await runFaultScenario("tool_error");

  expect(outcome.stopReason).toBe("end_turn");
  expect(outcome.verification).toBe("refuted");
  const failed = outcome.events.some(
    (event) =>
      event.type === "tool_result" &&
      !event.result.ok &&
      event.result.error.includes("disk on fire"),
  );
  expect(failed).toBe(true);
});

test("a checkpoint save failure is reported as an event, not a crash", async () => {
  const outcome = await runFaultScenario("checkpoint_save_error");

  expect(outcome.error).toBeUndefined();
  expect(outcome.stopReason).toBe("end_turn");
  expect(
    outcome.events.some(
      (event) =>
        event.type === "checkpoint_failed" &&
        event.error.includes("store is on fire"),
    ),
  ).toBe(true);
});

test("a failed write restores the checkpoint and refutes the claim", async () => {
  const outcome = await runFaultScenario("write_error");

  expect(outcome.stopReason).toBe("end_turn");
  expect(outcome.verification).toBe("refuted");
  expect(outcome.targetContent).toBe("alpha\n");
});

test("a malformed tool call is rejected before dispatch", async () => {
  const outcome = await runFaultScenario("malformed_call");

  expect(outcome.stopReason).toBe("end_turn");
  expect(outcome.verification).toBe("refuted");
  const rejected = outcome.events.some(
    (event) =>
      event.type === "tool_result" &&
      !event.result.ok &&
      event.result.error.includes("invalid arguments"),
  );
  expect(rejected).toBe(true);
});

test("a ledger write failure stops the run with that error and no completion claim", async () => {
  const outcome = await runFaultScenario("ledger_write_error");

  expect(outcome.error).toContain("ledger write failed");
  expect(outcome.stopReason).toBeUndefined();
  expect(outcome.verification).not.toBe("verified");
});
