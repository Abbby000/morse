import { toolGrants } from "../compose";
import type { CapabilityGrant } from "../capabilities";
import type { SandboxPolicy } from "../sandbox";
import type { AcceptanceCriterion } from "./types";

export type SubagentPresetName =
  | "scout"
  | "builder"
  | "reviewer"
  | "researcher"
  | "runner"
  | "specialist";

export type SubagentWorkspaceMode =
  | "read-only"
  | "same-workspace"
  | "snapshot-isolated";

export type SubagentApprovalMode =
  | "ask-parent"
  | "ask-user-via-parent"
  | "deny-by-default";

export type SubagentConcurrencyClass = "read-only" | "disjoint-write" | "serial";

export type SubagentBudgets = {
  readonly turns?: number;
  readonly tokens?: number;
  readonly costUsd?: number;
  readonly wallClockMs?: number;
};

export type SubagentOutputContract = {
  readonly resultSchema?: unknown;
  readonly artifactRefs?: readonly string[];
};

export type SubagentSpec = {
  readonly purpose: string;
  readonly acceptanceCriteria?: readonly AcceptanceCriterion[];
  readonly preset?: SubagentPresetName;
  readonly model?: string;
  readonly effort?: string;
  readonly instructions?: string;
  readonly skills?: readonly string[];
  readonly tools?: readonly string[];
  readonly sandbox?: SandboxPolicy;
  readonly workspaceMode?: SubagentWorkspaceMode;
  readonly ontologyPacks?: readonly string[];
  readonly budgets?: SubagentBudgets;
  readonly concurrencyClass?: SubagentConcurrencyClass;
  readonly outputContract?: SubagentOutputContract;
  readonly approvalMode?: SubagentApprovalMode;
  readonly maxDepth?: number;
  readonly fanOutCap?: number;
  readonly ttlMs?: number;
};

export type SubagentPreset = {
  readonly name: SubagentPresetName;
  readonly description: string;
  readonly tools: readonly string[];
  readonly workspaceMode: SubagentWorkspaceMode;
  readonly concurrencyClass?: SubagentConcurrencyClass;
};

export const SUBAGENT_PRESET_NAMES: readonly SubagentPresetName[] = [
  "scout",
  "builder",
  "reviewer",
  "researcher",
  "runner",
  "specialist",
];

export const SUBAGENT_PRESETS: Readonly<
  Record<SubagentPresetName, SubagentPreset>
> = {
  scout: {
    name: "scout",
    description: "read-only exploration: search, read, summarize, cite",
    tools: ["read", "search", "list"],
    workspaceMode: "read-only",
    concurrencyClass: "read-only",
  },
  builder: {
    name: "builder",
    description: "implements within a disjoint write scope",
    tools: ["read", "search", "list", "write", "edit"],
    workspaceMode: "same-workspace",
    concurrencyClass: "disjoint-write",
  },
  reviewer: {
    name: "reviewer",
    description: "read + test execution; produces evidence, edits nothing",
    tools: ["read", "search", "list", "bash"],
    workspaceMode: "read-only",
  },
  researcher: {
    name: "researcher",
    description: "external sources, everything trust-labelled",
    tools: ["read", "search", "list"],
    workspaceMode: "read-only",
    concurrencyClass: "read-only",
  },
  runner: {
    name: "runner",
    description: "bounded shell work: tests, builds, benchmarks",
    tools: ["read", "list", "bash"],
    workspaceMode: "same-workspace",
    concurrencyClass: "serial",
  },
  specialist: {
    name: "specialist",
    description: "any of the above plus a domain ontology pack",
    tools: [],
    workspaceMode: "same-workspace",
  },
};

export type ToolGrantDenialCause = "ceiling" | "parent";

export type ToolGrantDenial = {
  readonly tool: string;
  readonly cause: ToolGrantDenialCause;
  readonly unavailable: "unavailable";
  readonly error: string;
};

export type ToolGrantIntersection = {
  readonly tools: readonly string[];
  readonly grants: readonly CapabilityGrant[];
  readonly denied: readonly ToolGrantDenial[];
};

/**
 * Effective tools are the requested tools present in both the host ceiling
 * and the parent grant, in requested order. A requested tool outside either
 * layer is not granted and is reported in `denied` with the layer that
 * caused it, matching the unavailable result shape tool dispatch returns.
 */
export function intersectToolGrants(
  ceiling: readonly string[],
  parent: readonly string[],
  requested: readonly string[],
): ToolGrantIntersection {
  const ceilingTools = new Set(ceiling);
  const parentTools = new Set(parent);
  const tools: string[] = [];
  const denied: ToolGrantDenial[] = [];
  const seen = new Set<string>();

  for (const tool of requested) {
    if (seen.has(tool)) continue;
    seen.add(tool);
    const cause = denialCause(tool, ceilingTools, parentTools);
    if (cause === null) {
      tools.push(tool);
    } else {
      denied.push({
        tool,
        cause,
        unavailable: "unavailable",
        error: `tool "${tool}" was denied by the ${cause} grant`,
      });
    }
  }

  return { tools, grants: toolGrants(tools), denied };
}

function denialCause(
  tool: string,
  ceilingTools: ReadonlySet<string>,
  parentTools: ReadonlySet<string>,
): ToolGrantDenialCause | null {
  if (!ceilingTools.has(tool)) return "ceiling";
  if (!parentTools.has(tool)) return "parent";
  return null;
}

/** Each budget is the smallest value any layer sets, omitted when no layer sets it. */
export function intersectBudgets(
  ceiling: SubagentBudgets,
  parent: SubagentBudgets,
  requested: SubagentBudgets,
): SubagentBudgets {
  const budgets: {
    turns?: number;
    tokens?: number;
    costUsd?: number;
    wallClockMs?: number;
  } = {};
  for (const field of ["turns", "tokens", "costUsd", "wallClockMs"] as const) {
    const values = [ceiling[field], parent[field], requested[field]].filter(
      (value): value is number => value !== undefined,
    );
    if (values.length > 0) budgets[field] = Math.min(...values);
  }
  return budgets;
}

export const SUBAGENT_DEPTH_CEILING = 3;
export const SUBAGENT_FAN_OUT_CAP = 8;

function budgetErrors(budgets: SubagentBudgets): readonly string[] {
  const errors: string[] = [];
  for (const field of ["turns", "tokens", "wallClockMs"] as const) {
    const value = budgets[field];
    if (value !== undefined && (!Number.isSafeInteger(value) || value < 1)) {
      errors.push(`budgets.${field} must be a positive integer`);
    }
  }
  if (
    budgets.costUsd !== undefined &&
    (!Number.isFinite(budgets.costUsd) || budgets.costUsd <= 0)
  ) {
    errors.push("budgets.costUsd must be a positive number");
  }
  return errors;
}

function capErrors(
  value: number,
  name: string,
  label: string,
  ceiling: number,
): readonly string[] {
  if (!Number.isSafeInteger(value) || value < 0) {
    return [`${name} must be a non-negative integer`];
  }
  if (value > ceiling) {
    return [`${name} exceeds the ${label} of ${ceiling}`];
  }
  return [];
}

/** Returns one message per violated rule. An empty list means the spec is valid. */
export function validateSubagentSpec(
  spec: SubagentSpec,
): readonly string[] {
  const errors: string[] = [];
  if (spec.budgets !== undefined) {
    errors.push(...budgetErrors(spec.budgets));
  }
  if (spec.maxDepth !== undefined) {
    errors.push(
      ...capErrors(
        spec.maxDepth,
        "maxDepth",
        "depth ceiling",
        SUBAGENT_DEPTH_CEILING,
      ),
    );
  }
  if (spec.fanOutCap !== undefined) {
    errors.push(
      ...capErrors(
        spec.fanOutCap,
        "fanOutCap",
        "fan-out cap",
        SUBAGENT_FAN_OUT_CAP,
      ),
    );
  }
  return errors;
}
