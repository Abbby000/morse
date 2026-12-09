/**
 * Deterministic eval runner. Tasks use the scripted provider, so no network,
 * credentials or API key are needed. Run: bun evals/runner.ts [--smoke] [--repeat N]
 */
import { mkdtemp, readdir, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { RunResult } from "@morse/core";
import { agentTaskRunner } from "./agent-runner.ts";
import { allTasks, smokeTasks } from "./tasks/index.ts";
import type {
  EvalResult,
  EvalSuiteResult,
  EvalTask,
  TaskRunner,
} from "./types.ts";

/** One repetition of a task: its outcome and how long the runner took. */
export type RepetitionOutcome = {
  readonly pass: boolean;
  readonly durationMs: number;
};

/** Per-task repetition counts and duration spread. Stddev is population-wide. */
export type EvalTaskSummary = {
  readonly id: string;
  readonly repetitions: readonly RepetitionOutcome[];
  readonly totalRuns: number;
  readonly passCount: number;
  readonly durationMeanMs: number;
  readonly durationStddevMs: number;
};

/**
 * Workspace evidence handed to a task check on its second call. `files` keys
 * are workspace-relative paths with forward slashes. A path the run did not
 * produce is absent from the map, so `fileBytes` returns `undefined` for it.
 */
export type TaskCheckContext = {
  readonly workspace: string;
  readonly files: ReadonlyMap<string, Uint8Array>;
  readonly fileBytes: (relativePath: string) => Uint8Array | undefined;
};

type CheckWithContext = (
  result: RunResult,
  context?: TaskCheckContext,
) => boolean;

export type RunEvalsOptions = {
  readonly repeat?: number;
  /** Clock for duration measurement; injectable so tests stay deterministic. */
  readonly now?: () => number;
};

/**
 * Suite result. `repeat` and `summaries` are present only when repeat > 1,
 * so the default single-pass report keeps its exact previous shape.
 */
export type RunEvalsResult = EvalSuiteResult & {
  readonly repeat?: number;
  readonly summaries?: readonly EvalTaskSummary[];
};

export function summarize(results: readonly EvalResult[]): EvalSuiteResult {
  return {
    results,
    passed: results.filter((item) => item.pass).length,
    failed: results.filter((item) => !item.pass).length,
  };
}

function summarizeRepetitions(
  id: string,
  repetitions: readonly RepetitionOutcome[],
): EvalTaskSummary {
  const totalRuns = repetitions.length;
  const durationMeanMs =
    repetitions.reduce((sum, item) => sum + item.durationMs, 0) / totalRuns;
  const variance =
    repetitions.reduce(
      (sum, item) => sum + (item.durationMs - durationMeanMs) ** 2,
      0,
    ) / totalRuns;
  return {
    id,
    repetitions,
    totalRuns,
    passCount: repetitions.filter((item) => item.pass).length,
    durationMeanMs,
    durationStddevMs: Math.sqrt(variance),
  };
}

export async function runEvals(
  tasks: readonly EvalTask[],
  runTask: TaskRunner,
  options: RunEvalsOptions = {},
): Promise<RunEvalsResult> {
  const repeat = options.repeat ?? 1;
  if (!Number.isInteger(repeat) || repeat < 1) {
    throw new RangeError(`repeat must be a positive integer, got ${repeat}`);
  }
  const now = options.now ?? (() => performance.now());
  const results: EvalResult[] = [];
  const summaries: EvalTaskSummary[] = [];
  for (const task of tasks) {
    const repetitions: RepetitionOutcome[] = [];
    for (let run = 0; run < repeat; run += 1) {
      const startedAt = now();
      let result: EvalResult;
      try {
        result = await runTask(task);
      } catch (error) {
        result = {
          id: task.id,
          pass: false,
          detail: error instanceof Error ? error.message : String(error),
        };
      }
      const durationMs = now() - startedAt;
      results.push(result);
      repetitions.push({ pass: result.pass, durationMs });
    }
    if (repeat > 1) summaries.push(summarizeRepetitions(task.id, repetitions));
  }
  const suite = summarize(results);
  return repeat > 1 ? { ...suite, repeat, summaries } : suite;
}

/** Parse `--repeat N` / `--repeat=N`; defaults to 1 when the flag is absent. */
export function parseRepeat(argv: readonly string[]): number {
  let repeat = 1;
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    let raw: string | undefined;
    if (arg === "--repeat") {
      raw = argv[index + 1];
      index += 1;
    } else if (arg?.startsWith("--repeat=")) {
      raw = arg.slice("--repeat=".length);
    } else {
      continue;
    }
    const value = raw === undefined ? Number.NaN : Number(raw);
    if (!Number.isInteger(value) || value < 1) {
      throw new Error(
        `--repeat needs a positive integer, got ${raw ?? "(missing)"}`,
      );
    }
    repeat = value;
  }
  return repeat;
}

export function formatReport(suite: RunEvalsResult): string {
  const lines = suite.results.map(
    (item) => `${item.pass ? "PASS" : "FAIL"}  ${item.id}  ${item.detail}`,
  );
  for (const summary of suite.summaries ?? []) {
    lines.push(
      `variance  ${summary.id}  pass ${summary.passCount}/${summary.totalRuns}` +
        `  duration mean ${summary.durationMeanMs.toFixed(2)}ms` +
        ` stddev ${summary.durationStddevMs.toFixed(2)}ms`,
    );
  }
  lines.push(`evals: ${suite.passed} pass, ${suite.failed} fail`);
  return lines.join("\n");
}

function relativeKey(path: string): string {
  return path.replace(/\\/g, "/").replace(/^\.\//, "");
}

async function collectWorkspacePaths(
  dir: string,
  prefix: string,
): Promise<string[]> {
  let entries;
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch {
    return [];
  }
  const nested = await Promise.all(
    entries.map(async (entry) => {
      const relative = prefix ? `${prefix}/${entry.name}` : entry.name;
      if (entry.isDirectory()) {
        return collectWorkspacePaths(join(dir, entry.name), relative);
      }
      return entry.isFile() || entry.isSymbolicLink() ? [relative] : [];
    }),
  );
  return nested.flat();
}

async function snapshotWorkspaceFiles(
  workspace: string,
): Promise<Map<string, Uint8Array>> {
  const paths = await collectWorkspacePaths(workspace, "");
  const files = new Map<string, Uint8Array>();
  await Promise.all(
    paths.map(async (path) => {
      files.set(path, await readFile(join(workspace, path)));
    }),
  );
  return files;
}

/**
 * Wraps a task runner so the task check runs again after the run with the
 * workspace file bytes as a second argument. The wrapped runner calls the
 * check once without a context, so a check that needs file bytes fails
 * closed on that first call and is judged on the second. A runner that
 * never calls the check passes its result through unchanged.
 */
export function workspaceContextRunner(
  base: TaskRunner,
  workspace: string,
): TaskRunner {
  return async (task) => {
    let captured: RunResult | undefined;
    const check = task.check as CheckWithContext;
    const result = await base({
      ...task,
      check: (runResult) => {
        captured = runResult;
        return check(runResult);
      },
    });
    if (captured === undefined) return result;
    const files = await snapshotWorkspaceFiles(workspace);
    const context: TaskCheckContext = {
      workspace,
      files,
      fileBytes: (relativePath) => files.get(relativeKey(relativePath)),
    };
    const pass = check(captured, context);
    return pass === result.pass ? result : { ...result, pass };
  };
}

if (import.meta.main) {
  const smokeOnly = process.argv.includes("--smoke");
  let repeat: number;
  try {
    repeat = parseRepeat(process.argv.slice(2));
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(2);
  }
  const tasks = smokeOnly ? smokeTasks : allTasks;
  const workspace = await mkdtemp(join(tmpdir(), "morse-evals-"));
  await writeFile(join(workspace, "eval.ts"), "export const ok = true;\n");
  const suite = await runEvals(
    tasks,
    workspaceContextRunner(agentTaskRunner(workspace), workspace),
    { repeat },
  );
  console.log(formatReport(suite));
  process.exit(suite.failed === 0 ? 0 : 1);
}
