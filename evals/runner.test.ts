import { expect, test } from "bun:test";
import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { RunResult } from "@morse/core";
import {
  formatReport,
  parseRepeat,
  runEvals,
  summarize,
  workspaceContextRunner,
  type TaskCheckContext,
} from "./runner.ts";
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

const runResult = (overrides: Partial<RunResult> = {}): RunResult => ({
  text: "done",
  stopReason: "end_turn",
  usage: { inputTokens: 0, outputTokens: 0 },
  ...overrides,
});

/** Mimics the agent runner contract. It calls the check once, with no context. */
const checkingRunner =
  (makeResult: () => RunResult): TaskRunner =>
  async (item) => {
    const result = makeResult();
    return { id: item.id, pass: item.check(result), detail: "end_turn" };
  };

const tempWorkspace = async (): Promise<string> =>
  mkdtemp(join(tmpdir(), "morse-runner-context-"));

test("workspace context exposes exact bytes of files written in the workspace", async () => {
  const workspace = await tempWorkspace();
  await writeFile(join(workspace, "report.txt"), "eval-write-ok\n");
  await mkdir(join(workspace, "notes"));
  await writeFile(join(workspace, "notes", "readme.md"), "hello\n");
  const seen: TaskCheckContext[] = [];
  const item: EvalTask = {
    id: "bytes",
    prompt: "bytes",
    script: [{ text: "done" }],
    check: (result, context?: TaskCheckContext) => {
      if (context !== undefined) seen.push(context);
      const report = context?.fileBytes("report.txt");
      const nested = context?.fileBytes("notes/readme.md");
      return (
        result.text === "done" &&
        report !== undefined &&
        new TextDecoder().decode(report) === "eval-write-ok\n" &&
        nested !== undefined &&
        new TextDecoder().decode(nested) === "hello\n"
      );
    },
  };
  const runner = workspaceContextRunner(
    checkingRunner(() => runResult()),
    workspace,
  );
  const result = await runner(item);
  expect(result.pass).toBe(true);
  expect(seen).toHaveLength(1);
  expect(seen[0]?.workspace).toBe(workspace);
  expect(seen[0]?.files.get("report.txt")).toEqual(
    new TextEncoder().encode("eval-write-ok\n"),
  );
});

test("workspace context reads a missing file as absent, not a throw", async () => {
  const workspace = await tempWorkspace();
  await writeFile(join(workspace, "report.txt"), "wrong\n");
  const missingIsAbsent: EvalTask = {
    id: "missing",
    prompt: "missing",
    script: [{ text: "done" }],
    check: (result, context?: TaskCheckContext) =>
      result.text === "done" &&
      context !== undefined &&
      context.fileBytes("missing.txt") === undefined &&
      !context.files.has("missing.txt"),
  };
  const wrongBytesFail: EvalTask = {
    id: "wrong-bytes",
    prompt: "wrong bytes",
    script: [{ text: "done" }],
    check: (result, context?: TaskCheckContext) => {
      const bytes = context?.fileBytes("report.txt");
      return (
        result.text === "done" &&
        bytes !== undefined &&
        new TextDecoder().decode(bytes) === "eval-write-ok\n"
      );
    },
  };
  const runner = workspaceContextRunner(
    checkingRunner(() => runResult()),
    workspace,
  );
  await expect(runner(missingIsAbsent)).resolves.toMatchObject({ pass: true });
  await expect(runner(wrongBytesFail)).resolves.toMatchObject({ pass: false });
});

test("workspace context leaves existing one-argument checks unchanged", async () => {
  const workspace = await tempWorkspace();
  const runner = workspaceContextRunner(
    checkingRunner(() => runResult()),
    workspace,
  );
  const passing: EvalTask = {
    id: "legacy-pass",
    prompt: "legacy",
    script: [{ text: "done" }],
    check: (result) => result.text === "done",
  };
  const failing: EvalTask = {
    ...passing,
    id: "legacy-fail",
    check: (result) => result.text === "nope",
  };
  await expect(runner(passing)).resolves.toMatchObject({ pass: true });
  await expect(runner(failing)).resolves.toMatchObject({ pass: false });
  const silent: TaskRunner = async (item) => ({
    id: item.id,
    pass: true,
    detail: "ok",
  });
  await expect(
    workspaceContextRunner(silent, workspace)(passing),
  ).resolves.toEqual({ id: "legacy-pass", pass: true, detail: "ok" });
});

test("write-and-verify smoke check requires the exact report bytes", () => {
  type SmokeCheck = (result: RunResult, context?: TaskCheckContext) => boolean;
  const writeTask = smokeTasks.find((item) => item.id === "write-and-verify");
  const check = writeTask?.check as SmokeCheck | undefined;
  const contextWith = (bytes: Uint8Array | undefined): TaskCheckContext => {
    const files = new Map<string, Uint8Array>();
    if (bytes !== undefined) files.set("report.txt", bytes);
    return {
      workspace: "unused",
      files,
      fileBytes: (path) => files.get(path),
    };
  };
  const verified = runResult({
    verification: "verified",
    verificationLedger: {
      evidence: [],
      mutations: { "report.txt": 1 },
      claims: [],
    },
  });
  const exact = new TextEncoder().encode("eval-write-ok\n");
  expect(check?.(verified, contextWith(exact))).toBe(true);
  expect(check?.(verified, contextWith(new TextEncoder().encode("no\n")))).toBe(
    false,
  );
  expect(check?.(verified, contextWith(undefined))).toBe(false);
  expect(check?.(verified)).toBe(false);
  expect(
    check?.(runResult({ verification: "verified" }), contextWith(exact)),
  ).toBe(false);
  const shellTask = smokeTasks.find((item) => item.id === "shell-echo");
  expect(
    shellTask?.check(
      runResult({ text: "eval-shell-ok", verification: "verified" }),
    ),
  ).toBe(true);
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
