import type { ExecutionAction, PolicyDecision } from "../protocols";

/** One action under evaluation by the Policy Enforcement Point. */
export type PolicyEvaluationInput = {
  readonly action: ExecutionAction;
  readonly mode: PolicyDecision["mode"];
  /** Tool dispatch working directory. Fact resolution absolutizes targets against it. */
  readonly cwd?: string;
};

/** The outcome of the gate for one action; nothing dispatches on a bare action. */
export type PolicyEvaluation = {
  readonly actionId: string;
  readonly capability: string;
  readonly decision: PolicyDecision;
};

/**
 * The single policy enforcement point. Every action crosses this gate:
 * built-in tools, adapters and plugins. Adapters never call the runtime
 * directly; they register here and the runtime migrates later.
 */
export interface PolicyEnforcementPoint {
  evaluate(input: PolicyEvaluationInput): PolicyEvaluation;
}
