import { expect, test } from "bun:test";
import type { AgentEvent } from "@morse/core";
import { render, setReasoningVisible } from "./render";

function capture(events: AgentEvent[]): string {
  const original = process.stdout.write.bind(process.stdout);
  let output = "";
  process.stdout.write = ((chunk: string) => {
    output += chunk;
    return true;
  }) as typeof process.stdout.write;
  try {
    for (const event of events) render(event);
  } finally {
    process.stdout.write = original;
  }
  return output;
}

test("a tool call is one line, with the argument a person reads", () => {
  const output = capture([
    { type: "run_start" },
    {
      type: "tool_call",
      call: { name: "read", args: { path: "a/b.ts" } },
    },
  ]);
  expect(output).toContain("read  a/b.ts");
  expect(
    output.split("\n").filter((line) => line.includes("read")).length,
  ).toBe(1);
});

test("a tool result is a summary under the tool line", () => {
  const output = capture([
    {
      type: "tool_result",
      call: { name: "read", args: { path: "a/b.ts" } },
      result: { ok: true, output: "  1| x\n  2| y" },
    },
  ]);
  expect(output).toContain("2 lines");
  expect(output).not.toContain("  1| x");
});

test("a failed tool shows the reason", () => {
  const output = capture([
    {
      type: "tool_result",
      call: { name: "bash", args: { command: "rm -rf x" } },
      result: {
        ok: false,
        error: "the user denied permission to run this command",
      },
    },
  ]);
  expect(output).toContain("denied");
});

test("the run summary lands on its own line", () => {
  const output = capture([
    { type: "run_start" },
    { type: "assistant_text_delta", text: "done" },
    { type: "usage", usage: { inputTokens: 10, outputTokens: 5 } },
    {
      type: "run_complete",
      stopReason: "end_turn",
      usage: { inputTokens: 10, outputTokens: 5 },
      durationMs: 1500,
      model: "test-model",
      contextPercent: 12,
    },
  ]);
  expect(output).toContain(
    "done\n  test-model · ctx 12% · 1 turn · 10 in / 5 out · 1.5s",
  );
});

test("an assistant reset discards a partial answer before the retry", () => {
  const output = capture([
    { type: "run_start" },
    { type: "assistant_text_delta", text: "partial " },
    { type: "assistant_reset" },
    { type: "assistant_text_delta", text: "done" },
    {
      type: "run_complete",
      stopReason: "end_turn",
      usage: { inputTokens: 1, outputTokens: 1 },
      durationMs: 100,
      model: "test-model",
      contextPercent: 1,
    },
  ]);
  expect(output).toContain("done\n  test-model");
  expect(output).not.toContain("partial");
});

test("a long delta with no newline is shown before the run ends", () => {
  const text = "a".repeat(300);
  const output = capture([{ type: "assistant_text_delta", text }]);
  expect(output).toContain(text);
});

test("a checkpoint failure is visible", () => {
  const output = capture([{ type: "checkpoint_failed", error: "disk full" }]);
  expect(output).toContain("checkpoint failed: disk full");
});

test("reasoning is hidden unless it is asked for", () => {
  setReasoningVisible(false);
  const hidden = capture([
    { type: "reasoning_delta", text: "secret thoughts" },
  ]);
  expect(hidden).toBe("");

  setReasoningVisible(true);
  const shown = capture([{ type: "reasoning_delta", text: "secret thoughts" }]);
  expect(shown).toContain("secret thoughts");
  setReasoningVisible(false);
});
