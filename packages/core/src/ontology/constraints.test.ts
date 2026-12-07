import { describe, expect, test } from "bun:test";
import type { ExecutionAction, PolicyDecision } from "../protocols";
import type {
  PolicyEnforcementPoint,
  PolicyEvaluationInput,
} from "../policy/types";
import {
  constraintPep,
  evaluateConstraints,
  type ConstraintPack,
  type PackConstraint,
} from "./constraints";
import {
  constraintPep as publicConstraintPep,
  evaluateConstraints as publicEvaluateConstraints,
  type ConstraintEvaluation,
} from "./index";

function action(
  capability = "fs.edit",
  params: Record<string, unknown> = {},
): ExecutionAction {
  return { id: `${capability}:1`, capability, params };
}

function packWith(
  capabilities: string[],
  typed: readonly PackConstraint[] = [],
  prose: readonly string[] = [],
): ConstraintPack {
  return {
    name: "fixture",
    constraints: typed,
    entityTypes: [
      {
        name: "File",
        description: "fixture file",
        capabilities,
        constraints: [...prose],
        preconditions: [],
      },
    ],
  };
}

function outcomeNamed(
  pack: ConstraintPack | ReturnType<typeof packWith>,
  act: ExecutionAction,
  name: string,
) {
  return evaluateConstraints(pack, act).outcomes.find(
    (outcome) => outcome.name === name,
  );
}

function allowingBase(calls: { count: number }): PolicyEnforcementPoint {
  return {
    evaluate: (input: PolicyEvaluationInput) => {
      calls.count += 1;
      const decision: PolicyDecision = {
        allow: true,
        mode: input.mode,
        reason: "capability granted by base",
      };
      return {
        actionId: input.action.id,
        capability: input.action.capability,
        decision,
      };
    },
  };
}

describe("evaluateConstraints", () => {
  test("a soft constraint with allow policy does not deny", () => {
    const pack = packWith(
      [],
      [
        {
          name: "annotation",
          kind: "deny-unless-annotated",
          policy: "allow",
        },
      ],
    );
    const result = evaluateConstraints(pack, action());
    expect(result.decision.allow).toBe(true);
    expect(result.allow).toBe(true);
    const outcome = result.outcomes.find(
      (entry) => entry.name === "annotation",
    );
    expect(outcome?.status).toBe("advisory");
    expect(outcome?.denied).toBe(false);
  });

  test("a constraint with deny policy denies when violated", () => {
    const pack = packWith(
      [],
      [
        {
          name: "annotation",
          kind: "deny-unless-annotated",
          policy: "deny",
        },
      ],
    );
    const result = evaluateConstraints(pack, action());
    expect(result.decision.allow).toBe(false);
    expect(result.decision.mode).toBe("apply");
    expect(result.decision.reason).toContain("annotation");
    expect(
      result.outcomes.find((entry) => entry.name === "annotation")?.status,
    ).toBe("violated");
  });

  test("a typed constraint carried per entity type denies", () => {
    const pack = {
      name: "fixture",
      entityTypes: [
        {
          name: "File",
          description: "fixture file",
          capabilities: [],
          constraints: [
            {
              name: "annotated",
              kind: "deny-unless-annotated",
              policy: "deny",
            } as unknown as string,
          ],
          preconditions: [],
        },
      ],
    };
    const result = evaluateConstraints(pack, action());
    expect(result.decision.allow).toBe(false);
    expect(
      result.outcomes.find((entry) => entry.name === "annotated")?.denied,
    ).toBe(true);
  });

  test("an unannotated capability is denied until annotated", () => {
    const pack = packWith(["fs.read"]);
    const result = evaluateConstraints(pack, action("fs.edit"));
    expect(result.decision.allow).toBe(false);
    expect(
      outcomeNamed(pack, action("fs.edit"), "annotated-capability")?.denied,
    ).toBe(true);
  });

  test("an action carrying an annotation satisfies the annotation rule", () => {
    const pack = packWith([]);
    const result = evaluateConstraints(
      pack,
      action("fs.edit", { annotated: true }),
    );
    expect(result.decision.allow).toBe(true);
  });

  test("a listed capability satisfies the annotation rule", () => {
    const pack = packWith(["fs.edit"]);
    expect(evaluateConstraints(pack, action()).decision.allow).toBe(true);
  });

  test("prose constraints are advisory and never deny", () => {
    const pack = packWith(
      ["fs.edit"],
      [],
      ["a mutation requires an allowing policy decision"],
    );
    const result = evaluateConstraints(pack, action());
    expect(result.decision.allow).toBe(true);
    const prose = result.outcomes.filter((entry) => entry.kind === "prose");
    expect(prose.length).toBe(1);
    expect(prose[0]?.status).toBe("advisory");
    expect(prose[0]?.reason).toContain("a mutation requires");
  });

  test("a capability-scoped constraint is skipped for other capabilities", () => {
    const pack = packWith(
      ["fs.edit"],
      [
        {
          name: "delete-annotation",
          kind: "deny-unless-annotated",
          policy: "deny",
          capability: "fs.delete",
        },
      ],
    );
    const result = evaluateConstraints(pack, action("fs.edit"));
    expect(result.decision.allow).toBe(true);
    expect(
      result.outcomes.find((entry) => entry.name === "delete-annotation")
        ?.status,
    ).toBe("skipped");
  });

  test("forward chaining lets a satisfied constraint satisfy a later one", () => {
    const pack = packWith(
      ["fs.edit"],
      [
        {
          name: "checkpointed",
          kind: "requires",
          requires: "checkpoint",
          policy: "deny",
        },
        {
          name: "ready",
          kind: "requires",
          requires: "satisfied:checkpointed",
          policy: "deny",
        },
      ],
    );
    const held = evaluateConstraints(
      pack,
      action("fs.edit", { checkpoint: true }),
    );
    expect(held.decision.allow).toBe(true);
    expect(held.outcomes.find((entry) => entry.name === "ready")?.status).toBe(
      "satisfied",
    );

    const missing = evaluateConstraints(pack, action());
    expect(missing.decision.allow).toBe(false);
    expect(
      missing.outcomes.find((entry) => entry.name === "ready")?.status,
    ).toBe("violated");
  });
});

describe("constraintPep", () => {
  test("an annotated capability is allowed via the base PEP", () => {
    const calls = { count: 0 };
    const pep = constraintPep(allowingBase(calls), [packWith(["fs.edit"])]);
    const evaluation = pep.evaluate({ action: action(), mode: "apply" });
    expect(evaluation.decision.allow).toBe(true);
    expect(evaluation.decision.reason).toBe("capability granted by base");
    expect(calls.count).toBe(1);
  });

  test("constraint denial wins over an allowing base PEP", () => {
    const calls = { count: 0 };
    const pep = constraintPep(allowingBase(calls), [packWith(["fs.read"])]);
    const evaluation = pep.evaluate({
      action: action("fs.edit"),
      mode: "apply",
    });
    expect(evaluation.decision.allow).toBe(false);
    expect(evaluation.decision.reason).toContain("annotated-capability");
    expect(calls.count).toBe(0);
  });

  test("a denying base decision passes through for an annotated capability", () => {
    const base: PolicyEnforcementPoint = {
      evaluate: (input) => ({
        actionId: input.action.id,
        capability: input.action.capability,
        decision: {
          allow: false,
          mode: input.mode,
          reason: "capability not granted",
        },
      }),
    };
    const pep = constraintPep(base, [packWith(["fs.edit"])]);
    expect(
      pep.evaluate({ action: action(), mode: "apply" }).decision.allow,
    ).toBe(false);
  });

  test("with no packs the wrapper is the base PEP itself", () => {
    const base = allowingBase({ count: 0 });
    expect(constraintPep(base, [])).toBe(base);
  });
});

describe("public ontology index", () => {
  test("exports the constraint engine", () => {
    const result: ConstraintEvaluation = publicEvaluateConstraints(
      packWith(["fs.edit"]),
      action(),
    );
    expect(result.decision.allow).toBe(true);
    const base = allowingBase({ count: 0 });
    expect(publicConstraintPep(base, [])).toBe(base);
  });
});
