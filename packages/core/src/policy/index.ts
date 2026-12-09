import { createExecutionRequest, type ExecutionRequest } from "../protocols";
import type {
  PolicyEnforcementPoint,
  PolicyEvaluation,
  PolicyEvaluationInput,
} from "./types";

export {
  type PolicyEvaluation,
  type PolicyEvaluationInput,
  type PolicyEnforcementPoint,
} from "./types";

/** The gate outcome for one action. The request is null when dispatch is refused. */
export type PolicyGateResult = {
  readonly evaluation: PolicyEvaluation;
  readonly request: ExecutionRequest | null;
};

/**
 * Evaluates one action through the one gate and returns the full evaluation
 * beside the dispatchable request.
 */
export function evaluatePolicy(
  pep: PolicyEnforcementPoint,
  input: PolicyEvaluationInput,
): PolicyGateResult {
  const evaluation = pep.evaluate(input);
  return {
    evaluation,
    request: createExecutionRequest(input.action, evaluation.decision),
  };
}

/**
 * The one gate every action crosses. Returns the dispatchable execution
 * request, or null when the policy decision is missing or does not allow.
 */
export function dispatch(
  pep: PolicyEnforcementPoint,
  input: PolicyEvaluationInput,
): ExecutionRequest | null {
  return evaluatePolicy(pep, input).request;
}
