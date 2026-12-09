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

test("concurrent mutations to one entity run in order with rising sequences", async () => {
  const journal = createRunJournal(undefined);
  const order: string[] = [];
  const delay = (ms: number) =>
    new Promise<void>((resolve) => setTimeout(resolve, ms));

  const first = journal.mutation("File:a.ts", async () => {
    await delay(30);
    order.push("first");
    return "one";
  });
  const second = journal.mutation("File:a.ts", async () => {
    order.push("second");
    return "two";
  });

  const results = await Promise.all([first, second]);
  expect(order).toEqual(["first", "second"]);
  expect(results.map((r) => r.sequence)).toEqual([1, 2]);
  expect(results.map((r) => r.value)).toEqual(["one", "two"]);
  expect(journal.sequence("File:a.ts")).toBe(2);
});

test("mutations to different entities do not wait for each other", async () => {
  const journal = createRunJournal(undefined);
  const order: string[] = [];
  const delay = (ms: number) =>
    new Promise<void>((resolve) => setTimeout(resolve, ms));

  const slow = journal.mutation("File:slow.ts", async () => {
    await delay(40);
    order.push("slow");
  });
  const fast = journal.mutation("File:fast.ts", async () => {
    order.push("fast");
  });

  await Promise.all([slow, fast]);
  expect(order).toEqual(["fast", "slow"]);
  expect(journal.sequence("File:slow.ts")).toBe(1);
  expect(journal.sequence("File:fast.ts")).toBe(1);
  expect(journal.sequence("File:never-touched.ts")).toBe(0);
});

test("a failed mutation does not jam the queue for its entity", async () => {
  const journal = createRunJournal(undefined);
  const failing = journal.mutation("File:a.ts", async () => {
    throw new Error("boom");
  });
  const after = journal.mutation("File:a.ts", async () => "recovered");

  await expect(failing).rejects.toThrow("boom");
  const result = await after;
  expect(result.value).toBe("recovered");
  expect(result.sequence).toBe(2);
});

test("usage and run_complete carry token and latency attribution", () => {
  const events: AgentEvent[] = [];
  const journal = createRunJournal((event) => events.push(event));
  journal.usage({ inputTokens: 10, outputTokens: 5 });
  journal.runComplete({
    stopReason: "end_turn",
    usage: { inputTokens: 10, outputTokens: 5 },
    durationMs: 165,
    latency: { modelMs: 120, frameworkMs: 45 },
    model: "m",
    contextPercent: 1,
  });

  expect(events).toEqual([
    { type: "usage", usage: { inputTokens: 10, outputTokens: 5 } },
    {
      type: "run_complete",
      stopReason: "end_turn",
      usage: { inputTokens: 10, outputTokens: 5 },
      durationMs: 165,
      latency: { modelMs: 120, frameworkMs: 45 },
      model: "m",
      contextPercent: 1,
    },
  ]);
});

test("usage events carry an optional purpose", () => {
  const events: AgentEvent[] = [];
  const journal = createRunJournal((event) => events.push(event));
  journal.usage({ inputTokens: 1, outputTokens: 2 }, "compaction");
  journal.usage({ inputTokens: 3, outputTokens: 4 });

  expect(events).toEqual([
    {
      type: "usage",
      usage: { inputTokens: 1, outputTokens: 2 },
      purpose: "compaction",
    },
    { type: "usage", usage: { inputTokens: 3, outputTokens: 4 } },
  ]);
});
