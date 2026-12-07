import { expect, test } from "bun:test";
import { formatReport, runEvals, summarize } from "./runner.ts";
import { smokeTasks } from "./tasks/smoke.ts";
import type { EvalResult, EvalTask, TaskRunner } from "./types.ts";

const task = (id: string): EvalTask => ({
  id,
  prompt: id,
  script: [{ text: id }],
  check: () => true,
});

test("summarize counts pass and fail", () => {
  const results: EvalResult[] = [
    { id: "a", pass: true, detail: "ok" },
    { id: "b", pass: false, detail: "wrong" },
  ];
  expect(summarize(results)).toEqual({ results, passed: 1, failed: 1 });
  expect(formatReport(summarize(results))).toContain("evals: 1 pass, 1 fail");
});

test("runEvals runs every task with the injected runner", async () => {
  const seen: string[] = [];
  const runner: TaskRunner = async (item) => {
    seen.push(item.id);
    return { id: item.id, pass: true, detail: "ok" };
  };
  const suite = await runEvals([task("one"), task("two")], runner);
  expect(seen).toEqual(["one", "two"]);
  expect(suite.passed).toBe(2);
  expect(suite.failed).toBe(0);
});

test("runEvals records a thrown task as a failure and keeps going", async () => {
  const runner: TaskRunner = async (item) => {
    if (item.id === "boom") throw new Error("provider exploded");
    return { id: item.id, pass: true, detail: "ok" };
  };
  const suite = await runEvals([task("boom"), task("fine")], runner);
  expect(suite.failed).toBe(1);
  expect(suite.results[0]?.detail).toBe("provider exploded");
  expect(suite.results[1]?.pass).toBe(true);
});

test("smoke set has four deterministic tasks", () => {
  expect(smokeTasks.map((item) => item.id)).toEqual([
    "plain-answer",
    "read-evidence",
    "code-workspace-read",
    "failed-read-is-refuted",
  ]);
});
