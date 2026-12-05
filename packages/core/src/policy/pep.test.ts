import { expect, test } from "bun:test";
import {
  createExecutionRequest,
  type ExecutionAction,
  type PolicyDecision,
} from "../protocols";
import {
  dispatch,
  type PolicyEvaluationInput,
  type PolicyEnforcementPoint,
} from "./index";

const action: ExecutionAction = {
  id: "edit:code:a.ts",
  capability: "fs.edit",
  params: { path: "a.ts" },
};

function pointWith(decision: PolicyDecision): PolicyEnforcementPoint {
  return {
    evaluate: () => ({
      actionId: action.id,
      capability: action.capability,
      decision,
    }),
  };
}

test("an action without a policy decision cannot be dispatched", () => {
  expect(createExecutionRequest(action, null)).toBeNull();
});

test("a refused action never becomes a dispatchable request", () => {
  const request = dispatch(
    pointWith({
      allow: false,
      mode: "apply",
      reason: "capability not granted",
    }),
    { action, mode: "apply" },
  );
  expect(request).toBeNull();
});

test("an allowed action through the enforcement point dispatches", () => {
  const request = dispatch(
    pointWith({ allow: true, mode: "apply", reason: "capability granted" }),
    { action, mode: "apply" },
  );
  expect(request).not.toBeNull();
  expect(request?.actionId).toBe(action.id);
  expect(request?.capability).toBe(action.capability);
  expect(request?.decision.allow).toBe(true);
});
