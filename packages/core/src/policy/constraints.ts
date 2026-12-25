import {
  CODE_WORKSPACE_PACK,
  factsForAction as ontologyFactsForAction,
  targetPathsOf,
  type ConstraintPack,
  type OntologyPack,
  type PackConstraint,
  type PackConstraintKind,
  type PackConstraintPolicy,
  type WorldModel,
} from "@morse/ontology";
import type { ExecutionAction, PolicyDecision } from "../protocols";
import type {
  PolicyEnforcementPoint,
  PolicyEvaluation,
  PolicyEvaluationInput,
} from "./types";

/**
 * Constraint engine feeding the PEP (ARCHITECTURE constraint step).
 *
 * Packs declare capabilities, constraints, and preconditions today as
 * strings. Strings are prose invariants: they cannot be evaluated
 * mechanically, so they are adapted as advisory outcomes (policy
 * "allow") that are recorded for audit and never deny on their own.
 *
 * Mechanical verdicts come from typed `PackConstraint` entries, which a
 * pack may carry at pack level (`constraints` field) or per entity type
 * (objects in place of strings in a `constraints` array). A typed
 * constraint is violated when its requirement is absent from the facts
 * collected from the action and the pack. A violated constraint denies
 * only when its policy is "deny"; policy "allow" is soft and produces
 * an advisory outcome instead. Omitting the policy defaults to "deny".
 *
 * Untrusted capabilities are denied until annotated, fail closed. A
 * capability is annotated when the pack lists it in some entity type's
 * capabilities, or the action carries an annotation (see
 * `actionTokens`). When no typed deny-unless-annotated constraint
 * applies to the action, one implicit hard constraint covers this rule.
 * Pass `requireAnnotation: false` to turn it off.
 *
 * Evaluation is bounded forward chaining. Facts start as the action
 * tokens plus the pack's capability strings plus any extra facts the
 * caller supplies. Each satisfied constraint derives a
 * `satisfied:<name>` fact that later constraints may require. Rounds
 * repeat until no new fact appears or `MAX_CONSTRAINT_ROUNDS` rounds
 * have run, whichever comes first. A `requires` value containing
 * `{path}` is resolved against each target path extracted from the
 * action params, and every resolved fact must be present.
 */

export type ConstraintOutcomeStatus =
  "satisfied" | "violated" | "advisory" | "skipped";

/** The outcome of one constraint against one action. */
export type ConstraintOutcome = {
  readonly name: string;
  readonly kind: PackConstraintKind | "prose";
  readonly policy: PackConstraintPolicy;
  readonly status: ConstraintOutcomeStatus;
  readonly denied: boolean;
  readonly reason: string;
  readonly capability?: string;
};

/**
 * A `PolicyDecision` plus the outcome that produced it. The decision is
 * present both flattened and under `decision` so callers can use either
 * the decision fields directly or pass `decision` on to the PEP.
 */
export type ConstraintEvaluation = PolicyDecision & {
  readonly decision: PolicyDecision;
  readonly outcomes: readonly ConstraintOutcome[];
};

export type EvaluateConstraintsOptions = {
  readonly constraints?: readonly PackConstraint[];
  readonly facts?: Iterable<string>;
  readonly requireAnnotation?: boolean;
  readonly mode?: PolicyDecision["mode"];
  /** Dispatch cwd. Template targets absolutize against it like facts do. */
  readonly cwd?: string;
};

export const MAX_CONSTRAINT_ROUNDS = 8;

const ANNOTATED = "annotated";
const IMPLICIT_CONSTRAINT_NAME = "annotated-capability";
const TOKEN_LIST_KEYS = new Set([
  "annotations",
  "capabilities",
  "facts",
  "preconditions",
  "requires",
  "tokens",
]);

/**
 * Facts an action carries about itself. Boolean params contribute their
 * key (`checkpoint: true` satisfies a requirement for "checkpoint").
 * String lists under known keys contribute their entries. A string
 * `annotation` param also counts as the "annotated" fact.
 */
function actionTokens(action: ExecutionAction): Set<string> {
  const tokens = new Set<string>();
  for (const [key, value] of Object.entries(action.params)) {
    if (value === true) tokens.add(key);
    if (!TOKEN_LIST_KEYS.has(key)) continue;
    if (typeof value === "string") tokens.add(value);
    if (Array.isArray(value)) {
      for (const entry of value) {
        if (typeof entry === "string") tokens.add(entry);
      }
    }
  }
  if (action.params["annotated"] === true) {
    tokens.add(ANNOTATED);
    tokens.add(`${ANNOTATED}:${action.capability}`);
  }
  const annotation = action.params["annotation"];
  if (typeof annotation === "string" && annotation !== "") {
    tokens.add(annotation);
    tokens.add(ANNOTATED);
  }
  return tokens;
}

function isAnnotated(
  capabilities: readonly string[],
  capability: string,
  facts: ReadonlySet<string>,
  needed?: string,
): boolean {
  if (capabilities.includes(capability)) return true;
  if (facts.has(ANNOTATED) || facts.has(`${ANNOTATED}:${capability}`)) {
    return true;
  }
  return needed !== undefined && needed !== "" && facts.has(needed);
}

function packCapabilities(pack: OntologyPack): string[] {
  return pack.entityTypes.flatMap((entityType) => entityType.capabilities);
}

/**
 * Adapt one runtime constraint entry. Strings are prose and handled by
 * the caller. Objects are read defensively: an unknown kind becomes
 * "requires" and an unknown policy becomes "deny", so malformed data
 * fails closed rather than silently advising.
 */
function constraintFromUnknown(
  value: unknown,
  fallbackName: string,
): PackConstraint | null {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    return null;
  }
  const record: Record<string, unknown> = {};
  Object.assign(record, value);
  const text = (key: string): string | undefined => {
    const raw = record[key];
    return typeof raw === "string" && raw !== "" ? raw : undefined;
  };
  const constraint: PackConstraint = {
    name: text("name") ?? fallbackName,
    kind:
      record["kind"] === "deny-unless-annotated"
        ? "deny-unless-annotated"
        : "requires",
    policy: record["policy"] === "allow" ? "allow" : "deny",
    capability: text("capability"),
    requires: text("requires"),
    when: text("when"),
    annotation: text("annotation"),
  };
  return constraint;
}

function isConstraintPack(pack: OntologyPack): pack is ConstraintPack {
  return "constraints" in pack;
}

function typedConstraintsOf(pack: OntologyPack): PackConstraint[] {
  const typed: PackConstraint[] = [
    ...(isConstraintPack(pack) ? (pack.constraints ?? []) : []),
  ];
  for (const entityType of pack.entityTypes) {
    const entries: readonly unknown[] = [
      ...entityType.constraints,
      ...entityType.preconditions,
    ];
    entries.forEach((entry, index) => {
      const constraint = constraintFromUnknown(
        entry,
        `${entityType.name}#${index}`,
      );
      if (constraint !== null) typed.push(constraint);
    });
  }
  return typed;
}

function proseOutcomes(pack: OntologyPack): ConstraintOutcome[] {
  const outcomes: ConstraintOutcome[] = [];
  for (const entityType of pack.entityTypes) {
    entityType.constraints.forEach((entry, index) => {
      if (typeof entry !== "string") return;
      outcomes.push({
        name: `${pack.name}/${entityType.name}/constraints/${index}`,
        kind: "prose",
        policy: "allow",
        status: "advisory",
        denied: false,
        reason: `prose constraint is advisory: ${entry}`,
      });
    });
    entityType.preconditions.forEach((entry, index) => {
      if (typeof entry !== "string") return;
      outcomes.push({
        name: `${pack.name}/${entityType.name}/preconditions/${index}`,
        kind: "prose",
        policy: "allow",
        status: "advisory",
        denied: false,
        reason: `prose precondition is advisory: ${entry}`,
      });
    });
  }
  return outcomes;
}

function appliesTo(constraint: PackConstraint, capability: string): boolean {
  return (
    constraint.capability === undefined ||
    constraint.capability === capability ||
    constraint.capability === "*"
  );
}

type EvaluationContext = {
  readonly capability: string;
  readonly capabilities: readonly string[];
  readonly targetPaths: readonly string[];
};

/**
 * First missing concrete fact for a `{path}` template, or undefined when
 * every resolved fact is present. With no target path the template itself
 * is the missing fact, so the rule fails closed.
 */
function missingTemplateFact(
  template: string,
  facts: ReadonlySet<string>,
  targetPaths: readonly string[],
  whenTemplate?: string,
): string | undefined {
  if (targetPaths.length === 0) {
    return whenTemplate === undefined ? template : undefined;
  }
  for (const path of targetPaths) {
    if (whenTemplate !== undefined) {
      const condition = whenTemplate.split("{path}").join(path);
      if (!facts.has(condition)) continue;
    }
    const concrete = template.split("{path}").join(path);
    if (!facts.has(concrete)) return concrete;
  }
  return undefined;
}

function evaluateRequires(
  constraint: PackConstraint,
  facts: ReadonlySet<string>,
  context: EvaluationContext,
): { readonly satisfied: boolean; readonly missing: string } {
  const needed = constraint.requires ?? constraint.annotation ?? ANNOTATED;
  if (
    constraint.when !== undefined &&
    !constraint.when.includes("{path}") &&
    !facts.has(constraint.when)
  ) {
    return { satisfied: true, missing: needed };
  }
  const template = constraint.requires;
  if (template !== undefined && template.includes("{path}")) {
    const firstMissing = missingTemplateFact(
      template,
      facts,
      context.targetPaths,
      constraint.when,
    );
    return {
      satisfied: firstMissing === undefined,
      missing: firstMissing ?? template,
    };
  }
  return {
    satisfied:
      facts.has(needed) ||
      (needed === ANNOTATED &&
        isAnnotated(context.capabilities, context.capability, facts)),
    missing: needed,
  };
}

function evaluateOne(
  constraint: PackConstraint,
  facts: ReadonlySet<string>,
  context: EvaluationContext,
): ConstraintOutcome {
  const policy = constraint.policy ?? "deny";
  const base = {
    name: constraint.name,
    kind: constraint.kind,
    policy,
    ...(constraint.capability !== undefined
      ? { capability: constraint.capability }
      : {}),
  };
  if (!appliesTo(constraint, context.capability)) {
    return {
      ...base,
      status: "skipped",
      denied: false,
      reason: `constraint applies to ${constraint.capability}, not ${context.capability}`,
    };
  }
  let satisfied: boolean;
  let missing: string;
  if (constraint.kind === "deny-unless-annotated") {
    const needed = constraint.annotation ?? constraint.requires;
    satisfied = isAnnotated(
      context.capabilities,
      context.capability,
      facts,
      needed,
    );
    missing = needed ?? ANNOTATED;
  } else {
    ({ satisfied, missing } = evaluateRequires(constraint, facts, context));
  }
  if (satisfied) {
    return {
      ...base,
      status: "satisfied",
      denied: false,
      reason: `constraint ${constraint.name} satisfied`,
    };
  }
  return {
    ...base,
    status: policy === "deny" ? "violated" : "advisory",
    denied: policy === "deny",
    reason: `constraint ${constraint.name} requires ${missing} for ${context.capability}`,
  };
}

/**
 * Bounded forward chaining over typed constraints. Returns the final
 * outcomes and the fact set they were evaluated against, so the caller
 * can evaluate the implicit annotation rule against the same facts.
 */
function chainTypedConstraints(
  constraints: readonly PackConstraint[],
  initialFacts: Set<string>,
  context: EvaluationContext,
): { outcomes: ConstraintOutcome[]; facts: Set<string> } {
  const facts = new Set(initialFacts);
  let outcomes = constraints.map((constraint) =>
    evaluateOne(constraint, facts, context),
  );
  for (let round = 0; round < MAX_CONSTRAINT_ROUNDS; round++) {
    const derived = outcomes
      .filter((outcome) => outcome.status === "satisfied")
      .map((outcome) => `satisfied:${outcome.name}`)
      .filter((fact) => !facts.has(fact));
    if (derived.length === 0) break;
    for (const fact of derived) facts.add(fact);
    outcomes = constraints.map((constraint) =>
      evaluateOne(constraint, facts, context),
    );
  }
  return { outcomes, facts };
}

/**
 * Evaluate one pack's constraints for one action. Returns the
 * `PolicyDecision` the PEP should consume plus one outcome per
 * constraint. The decision allows unless a violated constraint has
 * policy "deny". Judgment about why a fact holds stays with callers;
 * this engine only reports whether the declared facts were present.
 */
export function evaluateConstraints(
  pack: OntologyPack,
  action: ExecutionAction,
  options?: EvaluateConstraintsOptions,
): ConstraintEvaluation {
  const capabilities = packCapabilities(pack);
  const typed = [...typedConstraintsOf(pack), ...(options?.constraints ?? [])];
  const context: EvaluationContext = {
    capability: action.capability,
    capabilities,
    targetPaths: targetPathsOf(action, options?.cwd),
  };
  const initialFacts = new Set<string>([
    ...actionTokens(action),
    ...capabilities,
    ...(options?.facts ?? []),
  ]);
  const chained = chainTypedConstraints(typed, initialFacts, context);
  const outcomes: ConstraintOutcome[] = [...chained.outcomes];

  const hasExplicitAnnotationRule = typed.some(
    (constraint) =>
      constraint.kind === "deny-unless-annotated" &&
      appliesTo(constraint, action.capability),
  );
  if (options?.requireAnnotation !== false && !hasExplicitAnnotationRule) {
    outcomes.push(
      evaluateOne(
        {
          name: IMPLICIT_CONSTRAINT_NAME,
          kind: "deny-unless-annotated",
          policy: "deny",
        },
        chained.facts,
        context,
      ),
    );
  }
  outcomes.push(...proseOutcomes(pack));

  const deniedOutcome = outcomes.find((outcome) => outcome.denied);
  const decision: PolicyDecision = {
    allow: deniedOutcome === undefined,
    mode: options?.mode ?? "apply",
    reason:
      deniedOutcome !== undefined
        ? deniedOutcome.reason
        : "no denying constraint",
  };
  return { ...decision, decision, outcomes };
}

function mergePacks(packs: readonly OntologyPack[]): ConstraintPack {
  return {
    name: packs.map((pack) => pack.name).join("+"),
    entityTypes: packs.flatMap((pack) => pack.entityTypes),
    constraints: packs.flatMap((pack) =>
      isConstraintPack(pack) ? (pack.constraints ?? []) : [],
    ),
  };
}

/**
 * Wrap a base PEP so pack constraints feed its decision. Constraint
 * denial wins and the base point is not consulted. Otherwise the base
 * decision passes through unchanged, so this wrapper is an input to
 * the one gate, never a second gate. With no packs it returns the
 * base point itself.
 */
export function constraintPep(
  base: PolicyEnforcementPoint,
  packs: readonly OntologyPack[],
  options?: {
    readonly requireAnnotation?: boolean;
    readonly factsForAction?: (
      action: ExecutionAction,
      input: PolicyEvaluationInput,
    ) => Iterable<string>;
  },
): PolicyEnforcementPoint {
  if (packs.length === 0) return base;
  const merged = mergePacks(packs);
  return {
    evaluate(input: PolicyEvaluationInput): PolicyEvaluation {
      const evaluation = evaluateConstraints(merged, input.action, {
        facts: options?.factsForAction?.(input.action, input),
        requireAnnotation: options?.requireAnnotation,
        mode: input.mode,
        cwd: input.cwd,
      });
      if (!evaluation.decision.allow) {
        return {
          actionId: input.action.id,
          capability: input.action.capability,
          decision: evaluation.decision,
        };
      }
      return base.evaluate(input);
    },
  };
}

/**
 * Convenience composition for hosts and the SDK: wraps a base allowing PEP
 * (or a caller-supplied base) with the ontology pack constraints fed by the
 * shared `WorldModel` instance. Pass the same `worldModel` into `Deps`.
 */
export function createOntologyPep(
  worldModel: WorldModel,
  options?: {
    readonly base?: PolicyEnforcementPoint;
    readonly packs?: readonly OntologyPack[];
    readonly requireAnnotation?: boolean;
  },
): PolicyEnforcementPoint {
  const base: PolicyEnforcementPoint = options?.base ?? {
    evaluate: (input) => ({
      actionId: input.action.id,
      capability: input.action.capability,
      decision: { allow: true, mode: input.mode, reason: "base allows" },
    }),
  };
  return constraintPep(base, options?.packs ?? [CODE_WORKSPACE_PACK], {
    requireAnnotation: options?.requireAnnotation ?? false,
    factsForAction: (action, input) =>
      ontologyFactsForAction(worldModel, action, input.cwd),
  });
}
