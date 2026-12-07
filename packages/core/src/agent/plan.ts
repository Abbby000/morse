import { z } from "zod";

/**
 * A structured plan for one run: named steps the model intends to take,
 * each optionally requiring earlier steps. Plans are validated before the
 * first turn so a bad plan never reaches a tool.
 */

const PlanStepSchema = z.strictObject({
  tool: z.string().min(1),
  args: z.record(z.string(), z.unknown()).optional(),
  requires: z.array(z.string().min(1)).optional(),
});

const PlanSchema = z.strictObject({
  goal: z.string().min(1),
  steps: z.array(PlanStepSchema).min(1),
});

export type PlanStep = z.infer<typeof PlanStepSchema>;
export type Plan = z.infer<typeof PlanSchema>;

export type PlanRejection = {
  readonly stepIndex: number;
  readonly tool: string;
  readonly reason: string;
};

export type PlanValidation =
  | { readonly ok: true; readonly plan: Plan }
  | { readonly ok: false; readonly rejection: PlanRejection };

/**
 * Validates an untrusted plan value against the advertised tool list.
 * A step may only require tools that appear in earlier steps.
 */
export function validatePlan(
  value: unknown,
  knownTools: readonly string[],
): PlanValidation {
  const parsed = PlanSchema.safeParse(value);
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    const where = first?.path.join(".") ?? "(root)";
    return {
      ok: false,
      rejection: {
        stepIndex: -1,
        tool: "",
        reason: `malformed plan at ${where}: ${first?.message ?? "invalid"}`,
      },
    };
  }
  const known = new Set(knownTools);
  const seen = new Set<string>();
  for (const [index, step] of parsed.data.steps.entries()) {
    if (!known.has(step.tool)) {
      return {
        ok: false,
        rejection: {
          stepIndex: index,
          tool: step.tool,
          reason: `unknown tool "${step.tool}"`,
        },
      };
    }
    for (const requirement of step.requires ?? []) {
      if (!seen.has(requirement)) {
        return {
          ok: false,
          rejection: {
            stepIndex: index,
            tool: step.tool,
            reason: `step ${index + 1} (${step.tool}) requires "${requirement}" to run first, but no earlier step does`,
          },
        };
      }
    }
    seen.add(step.tool);
  }
  return { ok: true, plan: parsed.data };
}
