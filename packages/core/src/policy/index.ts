import { createExecutionRequest, type ExecutionRequest } from "../protocols";
import type { PolicyEnforcementPoint, PolicyEvaluationInput } from "./types";

export {
  type PolicyEvaluation,
  type PolicyEvaluationInput,
  type PolicyEnforcementPoint,
} from "./types";

/**
 * The one gate every action crosses. Returns the dispatchable execution
 * request, or null when the policy decision is missing or does not allow.
 */
export function dispatch(
  pep: PolicyEnforcementPoint,
  input: PolicyEvaluationInput,
): ExecutionRequest | null {
  const evaluation = pep.evaluate(input);
  return createExecutionRequest(input.action, evaluation.decision);
}
