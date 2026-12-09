import { expect, test } from "bun:test";
import { formatReport, parseRepeat, runEvals, summarize } from "./runner.ts";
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

test("runEvals with repeat=3 reports per-task counts and duration spread", async () => {
  const attempts = new Map<string, number>();
  const runner: TaskRunner = async (item) => {
    const attempt = (attempts.get(item.id) ?? 0) + 1;
    attempts.set(item.id, attempt);
    if (item.id === "fail") return { id: item.id, pass: false, detail: "no" };
    if (item.id === "flaky") {
      return { id: item.id, pass: attempt !== 2, detail: `attempt ${attempt}` };
    }
    return { id: item.id, pass: true, detail: "ok" };
  };
  // One duration per repetition, consumed in run order:
  // pass 10/20/30, flaky 10/10/10, fail 5/5/5.
  const durations = [10, 20, 30, 10, 10, 10, 5, 5, 5];
  let calls = 0;
  let clock = 0;
  const now = (): number => {
    if (calls % 2 === 0) {
      calls += 1;
      return clock;
    }
    clock += durations[Math.floor(calls / 2)] ?? 0;
    calls += 1;
    return clock;
  };
  const suite = await runEvals(
    [task("pass"), task("flaky"), task("fail")],
    runner,
    { repeat: 3, now },
  );
  expect(suite.repeat).toBe(3);
  expect(suite.results).toHaveLength(9);
  expect(suite.passed).toBe(5);
  expect(suite.failed).toBe(4);
  expect(suite.summaries).toHaveLength(3);
  const [pass, flaky, fail] = suite.summaries ?? [];
  expect(pass?.totalRuns).toBe(3);
  expect(pass?.passCount).toBe(3);
  expect(pass?.repetitions.map((item) => item.pass)).toEqual([
    true,
    true,
    true,
  ]);
  expect(pass?.repetitions.map((item) => item.durationMs)).toEqual([
    10, 20, 30,
  ]);
  expect(pass?.durationMeanMs).toBe(20);
  expect(pass?.durationStddevMs).toBeCloseTo(Math.sqrt(200 / 3), 10);
  expect(flaky?.passCount).toBe(2);
  expect(flaky?.repetitions.map((item) => item.pass)).toEqual([
    true,
    false,
    true,
  ]);
  expect(flaky?.durationMeanMs).toBe(10);
  expect(flaky?.durationStddevMs).toBe(0);
  expect(fail?.passCount).toBe(0);
  expect(fail?.repetitions.map((item) => item.pass)).toEqual([
    false,
    false,
    false,
  ]);
  expect(fail?.durationMeanMs).toBe(5);
  expect(fail?.durationStddevMs).toBe(0);
  expect(formatReport(suite)).toContain("variance  flaky  pass 2/3");
  expect(formatReport(suite)).toContain("evals: 5 pass, 4 fail");
});

test("runEvals without repeat keeps the single-pass report shape", async () => {
  const runner: TaskRunner = async (item) => ({
    id: item.id,
    pass: true,
    detail: "ok",
  });
  for (const options of [undefined, {}, { repeat: 1 }] as const) {
    const suite = await runEvals([task("one")], runner, options);
    expect(suite).toEqual({
      results: [{ id: "one", pass: true, detail: "ok" }],
      passed: 1,
      failed: 0,
    });
    expect(formatReport(suite)).toBe("PASS  one  ok\nevals: 1 pass, 0 fail");
  }
  await expect(runEvals([task("one")], runner, { repeat: 0 })).rejects.toThrow(
    RangeError,
  );
});

test("runEvals counts a thrown repetition as a failed repetition", async () => {
  let attempt = 0;
  const runner: TaskRunner = async (item) => {
    attempt += 1;
    if (attempt === 2) throw new Error("provider exploded");
    return { id: item.id, pass: true, detail: "ok" };
  };
  const suite = await runEvals([task("boom")], runner, { repeat: 3 });
  expect(suite.summaries?.[0]?.passCount).toBe(2);
  expect(suite.summaries?.[0]?.repetitions.map((item) => item.pass)).toEqual([
    true,
    false,
    true,
  ]);
  expect(suite.results[1]?.detail).toBe("provider exploded");
});

test("parseRepeat parses --repeat and rejects bad values", () => {
  expect(parseRepeat([])).toBe(1);
  expect(parseRepeat(["--smoke"])).toBe(1);
  expect(parseRepeat(["--repeat", "3"])).toBe(3);
  expect(parseRepeat(["--repeat=2"])).toBe(2);
  expect(() => parseRepeat(["--repeat"])).toThrow("--repeat needs");
  expect(() => parseRepeat(["--repeat", "0"])).toThrow("--repeat needs");
  expect(() => parseRepeat(["--repeat", "x"])).toThrow("--repeat needs");
  expect(() => parseRepeat(["--repeat", "1.5"])).toThrow("--repeat needs");
});

test("smoke set has six deterministic tasks", () => {
  expect(smokeTasks.map((item) => item.id)).toEqual([
    "plain-answer",
    "read-evidence",
    "code-workspace-read",
    "failed-read-is-refuted",
    "write-and-verify",
    "shell-echo",
  ]);
});
