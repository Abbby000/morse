import { expect, test } from "bun:test";
import type { AgentEvent } from "@morse/core";
import { createHeadlessEmitter } from "./headless";

function captured(format: "plain" | "json") {
  let stdout = "";
  let stderr = "";
  const emitter = createHeadlessEmitter(format, {
    stdout: (text) => {
      stdout += text;
    },
    stderr: (text) => {
      stderr += text;
    },
  });
  return {
    emitter,
    stdout: () => stdout,
    stderr: () => stderr,
  };
}

const events: AgentEvent[] = [
  { type: "assistant_text_delta", text: "Hel" },
  { type: "tool_call", call: { name: "read", args: { path: "a.ts" } } },
  { type: "assistant_text_delta", text: "lo" },
];

test("plain format streams only the answer to stdout", () => {
  const { emitter, stdout, stderr } = captured("plain");
  for (const event of events) emitter.handle(event);
  emitter.finish("end_turn");
  expect(stdout()).toBe("Hello\n");
  expect(stderr()).toContain("read");
  expect(stderr()).not.toContain("Hello");
});

test("json format emits one object with the final text and usage", () => {
  const { emitter, stdout } = captured("json");
  emitter.handle({ type: "assistant_text_delta", text: "junk" });
  emitter.handle({ type: "assistant_reset" });
  emitter.handle({ type: "assistant_text_delta", text: "done" });
  emitter.handle({
    type: "usage",
    usage: { inputTokens: 10, outputTokens: 5 },
  });
  emitter.handle({
    type: "run_complete",
    stopReason: "end_turn",
    usage: { inputTokens: 10, outputTokens: 5 },
    durationMs: 100,
    model: "test-model",
    contextPercent: 1,
  });
  emitter.finish("end_turn");
  expect(JSON.parse(stdout())).toEqual({
    text: "done",
    stopReason: "end_turn",
    usage: { inputTokens: 10, outputTokens: 5 },
    numTurns: 1,
  });
});

test("json format includes the verification verdict when present", () => {
  const { emitter, stdout } = captured("json");
  for (const event of events) emitter.handle(event);
  emitter.finish("end_turn", "verified");
  expect(JSON.parse(stdout())).toEqual({
    text: "Hello",
    stopReason: "end_turn",
    numTurns: 0,
    verification: "verified",
  });
});

test("plain format reports the verification verdict on stderr only", () => {
  const { emitter, stdout, stderr } = captured("plain");
  for (const event of events) emitter.handle(event);
  emitter.finish("end_turn", "refuted");
  expect(stdout()).toBe("Hello\n");
  expect(stderr()).toContain("verification: refuted");
  expect(stdout()).not.toContain("verification");
});

test("json format emits an error object on failure", () => {
  const { emitter, stdout } = captured("json");
  emitter.fail("boom");
  expect(JSON.parse(stdout())).toEqual({ type: "error", message: "boom" });
});
