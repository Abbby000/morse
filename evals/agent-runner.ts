/** Runs one eval task through the real agent loop with a scripted model. */
import {
  createAgent,
  createCoreRuntime,
  type AccountId,
  type ModelInfo,
  type RunResult,
} from "@morse/core";
import { scriptedProvider } from "@morse/core/providers";
import {
  nodeFileSystem,
  resolveShell,
  spawnCommandRunner,
} from "@morse/adapters-local";
import type { EvalResult, EvalTask, TaskRunner } from "./types.ts";

const MODEL: ModelInfo = {
  slug: "eval-scripted",
  displayName: "Scripted eval model",
  contextWindow: 128000,
  autoCompactTokenLimit: null,
  baseInstructions: "",
  reasoningLevels: [],
  priority: 1,
  supportedInApi: true,
};

/** `cwd` must contain `eval.ts`; the read-evidence task uses that file. */
export function agentTaskRunner(cwd: string): TaskRunner {
  return async (task: EvalTask): Promise<EvalResult> => {
    const model = scriptedProvider(task.script);
    const runtime = createCoreRuntime();
    const agent = createAgent({
      cwd,
      deps: {
        model,
        credentials: {
          access: async () => ({
            bearer: "eval",
            account: "eval-account" as AccountId,
          }),
          invalidate: async () => {},
        },
        models: { list: async () => [MODEL] },
        fs: nodeFileSystem(),
        shell: spawnCommandRunner(),
        shellKind: resolveShell(),
        approval: { approve: async () => false },
        tools: runtime.tools,
        instructions: runtime.instructions,
      },
    });
    const result: RunResult = await agent.run(task.prompt, {
      acceptance: task.acceptance,
    });
    return {
      id: task.id,
      pass: task.check(result),
      detail: `${result.stopReason}${result.verification ? ` · ${result.verification}` : ""}`,
    };
  };
}
