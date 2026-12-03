/**
 * Deterministic eval runner. Tasks use the scripted provider, so no network,
 * credentials or API key are needed. Run: bun evals/runner.ts [--smoke]
 */
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { agentTaskRunner } from "./agent-runner.ts";
import { allTasks, smokeTasks } from "./tasks/index.ts";
import type {
  EvalResult,
  EvalSuiteResult,
  EvalTask,
  TaskRunner,
} from "./types.ts";

export function summarize(results: readonly EvalResult[]): EvalSuiteResult {
  return {
    results,
    passed: results.filter((item) => item.pass).length,
    failed: results.filter((item) => !item.pass).length,
  };
}

export async function runEvals(
  tasks: readonly EvalTask[],
  runTask: TaskRunner,
): Promise<EvalSuiteResult> {
  const results: EvalResult[] = [];
  for (const task of tasks) {
    try {
      results.push(await runTask(task));
    } catch (error) {
      results.push({
        id: task.id,
        pass: false,
        detail: error instanceof Error ? error.message : String(error),
      });
    }
  }
  return summarize(results);
}

export function formatReport(suite: EvalSuiteResult): string {
  const lines = suite.results.map(
    (item) => `${item.pass ? "PASS" : "FAIL"}  ${item.id}  ${item.detail}`,
  );
  lines.push(`evals: ${suite.passed} pass, ${suite.failed} fail`);
  return lines.join("\n");
}

if (import.meta.main) {
  const smokeOnly = process.argv.includes("--smoke");
  const tasks = smokeOnly ? smokeTasks : allTasks;
  const workspace = await mkdtemp(join(tmpdir(), "morse-evals-"));
  await writeFile(join(workspace, "eval.ts"), "export const ok = true;\n");
  const suite = await runEvals(tasks, agentTaskRunner(workspace));
  console.log(formatReport(suite));
  process.exit(suite.failed === 0 ? 0 : 1);
}
