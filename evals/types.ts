import type { AcceptanceCriterion, RunResult } from "@morse/core";
import type { ScriptedTurn } from "@morse/core/providers";

/** One deterministic evaluation: a model script and an automatic pass check. */
export type EvalTask = {
  readonly id: string;
  readonly prompt: string;
  readonly script: readonly ScriptedTurn[];
  readonly acceptance?: readonly AcceptanceCriterion[];
  readonly check: (result: RunResult) => boolean;
};

export type EvalResult = {
  readonly id: string;
  readonly pass: boolean;
  readonly detail: string;
};

export type EvalSuiteResult = {
  readonly results: readonly EvalResult[];
  readonly passed: number;
  readonly failed: number;
};

export type TaskRunner = (task: EvalTask) => Promise<EvalResult>;
