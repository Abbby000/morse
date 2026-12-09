import { describe, expect, test } from "bun:test";
import {
  createExecutionRequest,
  PEP_STEPS,
  type ExecutionAction,
  type PolicyDecision,
} from "./execution";

const action: ExecutionAction = {
  id: "a1",
  capability: "fs.read",
  params: { path: "src/main.ts" },
};

const allowed: PolicyDecision = {
  allow: true,
  mode: "apply",
  reason: "read-only within workspace",
};

describe("Execution Protocol", () => {
  test("the ten policy gate steps from ARCHITECTURE.md 302-312 are named", () => {
    expect(PEP_STEPS).toHaveLength(10);
    expect(PEP_STEPS[0]).toBe("schema-validation");
    expect(PEP_STEPS[9]).toBe("post-conditions");
  });

  test("an action with no policy decision cannot be framed", () => {
    expect(createExecutionRequest(action, null)).toBeNull();
  });

  test("a denied decision cannot be framed", () => {
    expect(
      createExecutionRequest(action, { ...allowed, allow: false }),
    ).toBeNull();
  });

  test("an allowed decision produces a framed request with the action id", () => {
    const framed = createExecutionRequest(action, allowed);
    expect(framed).not.toBeNull();
    expect(framed?.actionId).toBe("a1");
    expect(framed?.decision.allow).toBe(true);
  });

  test("an empty capability is rejected", () => {
    expect(
      createExecutionRequest({ ...action, capability: "" }, allowed),
    ).toBeNull();
  });
});
