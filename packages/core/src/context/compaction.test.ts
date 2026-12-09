import { expect, test } from "bun:test";
import {
  createContextTracker,
  digest,
  estimateTokens,
  groupHistory,
  planCompaction,
} from "./compaction";
import type { HistoryItem } from "../agent/types";

function exchange(label: string): HistoryItem[] {
  return [
    { role: "user", text: label },
    {
      kind: "tool_round",
      call: { id: `call-${label}`, name: "read", args: { path: label } },
      result: { ok: true, output: `output of ${label}` },
    },
  ];
}

test("context tracking never reports negative token counts", () => {
  const tracker = createContextTracker();
  tracker.record({ inputTokens: -5, outputTokens: -2 });
  expect(tracker.lastInputTokens()).toBe(0);
});

test("estimateTokens counts tool arguments and opaque continuation", () => {
  const history: HistoryItem[] = [
    {
      kind: "tool_round",
      call: { id: "c", name: "read", args: { path: "x".repeat(400) } },
      result: { ok: true, output: "" },
    },
    {
      role: "assistant",
      text: "",
      continuation: [{ id: "y".repeat(400) }],
    },
  ];
  expect(estimateTokens(history)).toBeGreaterThan(100);
});

test("planCompaction keeps the newest group and drops the older ones whole", () => {
  const history = [...exchange("first"), ...exchange("second")];
  const plan = planCompaction(history, 1);
  expect(plan).not.toBeNull();
  expect(plan!.drop.length).toBe(2);
  expect(plan!.keep.length).toBe(2);
  expect(plan!.drop[0]).toEqual({ role: "user", text: "first" });
});

test("planCompaction returns null when everything fits", () => {
  const history = exchange("only");
  expect(planCompaction(history, 100000)).toBeNull();
});

test("a tool call is never separated from its result", () => {
  const history = [...exchange("first"), ...exchange("second")];
  const plan = planCompaction(history, 1)!;
  const droppedRounds = plan.drop.filter((item) => "kind" in item);
  const keptRounds = plan.keep.filter((item) => "kind" in item);
  expect(droppedRounds.length).toBe(1);
  expect(keptRounds.length).toBe(1);
});

test("a summary starts its own group", () => {
  const history: HistoryItem[] = [
    { role: "summary", text: "earlier work" },
    { role: "user", text: "next task" },
  ];
  const groups = groupHistory(history);
  expect(groups.length).toBe(2);
});

test("digest reports what happened, including tool outcomes", () => {
  const text = digest(exchange("first"));
  expect(text).toContain("user: first");
  expect(text).toContain("tool read: output of first");
});

test("the newest group is kept even when it alone exceeds the budget", () => {
  const history: HistoryItem[] = [
    ...exchange("first"),
    { role: "user", text: "the new task" },
  ];
  const plan = planCompaction(history, 1);
  expect(plan).not.toBeNull();
  expect(plan!.keep).toEqual([{ role: "user", text: "the new task" }]);
  expect(
    plan!.drop.some((item) => !("kind" in item) && item.text === "first"),
  ).toBe(true);
});

test("a retained item in the oldest group survives the budget with its tool round", () => {
  const history = [
    ...exchange("first"),
    ...exchange("second"),
    ...exchange("third"),
  ];
  const plain = planCompaction(history, 1);
  expect(plain!.keep).toEqual(exchange("third"));

  const plan = planCompaction(
    history,
    1,
    2000,
    (item) => !("kind" in item) && item.text === "first",
  );
  expect(plan).not.toBeNull();
  expect(plan!.keep).toEqual([...exchange("first"), ...exchange("third")]);
  expect(
    plan!.keep.some((item) => "kind" in item && item.call.id === "call-first"),
  ).toBe(true);
  expect(
    plan!.drop.some((item) => "kind" in item && item.call.id === "call-first"),
  ).toBe(false);
});

test("omitting retain keeps the current newest-groups behavior", () => {
  const history = [...exchange("first"), ...exchange("second")];
  const omitted = planCompaction(history, 1);
  expect(omitted).toEqual(planCompaction(history, 1, 2000, undefined));
  expect(omitted!.keep).toEqual(exchange("second"));
  expect(omitted!.drop).toEqual(exchange("first"));
});

test("the same history and retain predicate produce an equal plan twice", () => {
  const history = [
    ...exchange("first"),
    ...exchange("second"),
    ...exchange("third"),
  ];
  const retain = (item: HistoryItem) =>
    !("kind" in item) && item.text === "second";
  const first = planCompaction(history, 1, 2000, retain);
  const second = planCompaction(history, 1, 2000, retain);
  expect(first).toEqual(second);
  expect(first!.keep).toEqual([...exchange("second"), ...exchange("third")]);
});
