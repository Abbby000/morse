import { expect, test } from "bun:test";
import type { AgentEvent } from "../agent/types";
import { createRunJournal } from "./journal";

test("an attempt streams deltas live and commits without a reset", () => {
  const events: AgentEvent[] = [];
  const journal = createRunJournal((event) => events.push(event));
  const attempt = journal.attempt();
  attempt.onDelta({ kind: "text", text: "a" });
  attempt.onDelta({ kind: "reasoning", text: "b" });
  attempt.commit();

  expect(events).toEqual([
    { type: "assistant_text_delta", text: "a" },
    { type: "reasoning_delta", text: "b" },
  ]);
});

test("a discarded attempt with streamed text emits one reset", () => {
  const events: AgentEvent[] = [];
  const journal = createRunJournal((event) => events.push(event));
  const attempt = journal.attempt();
  attempt.onDelta({ kind: "text", text: "partial" });
  attempt.discard();
  attempt.discard();

  expect(events).toEqual([
    { type: "assistant_text_delta", text: "partial" },
    { type: "assistant_reset" },
  ]);
});

test("a discarded attempt with no deltas emits nothing", () => {
  const events: AgentEvent[] = [];
  const journal = createRunJournal((event) => events.push(event));
  journal.attempt().discard();
  expect(events).toEqual([]);
});

test("a committed attempt cannot stream or discard again", () => {
  const events: AgentEvent[] = [];
  const journal = createRunJournal((event) => events.push(event));
  const attempt = journal.attempt();
  attempt.commit();
  attempt.onDelta({ kind: "text", text: "late" });
  attempt.discard();
  expect(events).toEqual([]);
});

test("journal methods emit the domain event shape", () => {
  const events: AgentEvent[] = [];
  const journal = createRunJournal((event) => events.push(event));
  journal.userMessage("hi");
  journal.runStart();
  journal.usage({ inputTokens: 1, outputTokens: 2 });
  journal.compaction(3);
  journal.checkpointFailed("disk full");
  journal.toolCall({ name: "read", args: { path: "a" } });
  journal.toolResult(
    { name: "read", args: { path: "a" } },
    { ok: true, output: "ok" },
  );
  journal.runComplete({
    stopReason: "end_turn",
    usage: { inputTokens: 1, outputTokens: 2 },
    durationMs: 5,
    model: "m",
    contextPercent: 1,
  });

  expect(events.map((event) => event.type)).toEqual([
    "user_message",
    "run_start",
    "usage",
    "compaction",
    "checkpoint_failed",
    "tool_call",
    "tool_result",
    "run_complete",
  ]);
});
