/**
 * Execution Protocol types. The action envelope passed to the single policy
 * gate. See ARCHITECTURE.md:269-312 and docs/adr/0001-session-protocol.md.
 * Types and framing only: no runtime, no caller migration.
 */

/** The ten ordered steps of the policy enforcement point. */
export const PEP_STEPS = [
  "schema-validation",
  "entity-resolution",
  "precondition-check",
  "constraint-evaluation",
  "policy-decision",
  "approval-roundtrip",
  "checkpoint-before-write",
  "sandboxed-execute",
  "record-observation",
  "post-conditions",
] as const;

export type PepStep = (typeof PEP_STEPS)[number];

export type ExecutionAction = {
  readonly id: string;
  readonly capability: string;
  readonly params: Readonly<Record<string, unknown>>;
};

export type PolicyDecision = {
  readonly allow: boolean;
  readonly mode: "read-only" | "propose" | "apply" | "autonomous";
  readonly reason: string;
};

export type ExecutionRequest = {
  readonly actionId: string;
  readonly capability: string;
  readonly params: Readonly<Record<string, unknown>>;
  readonly decision: PolicyDecision;
};

/** No request reaches the runtime without an allowing decision. */
export function createExecutionRequest(
  action: ExecutionAction,
  decision: PolicyDecision | null,
): ExecutionRequest | null {
  if (decision === null || !decision.allow) return null;
  if (action.id === "" || action.capability === "") return null;
  return {
    actionId: action.id,
    capability: action.capability,
    params: action.params,
    decision,
  };
}

export type CheckpointRef = {
  readonly id: string;
  readonly createdAt: string;
};

export type ExecutionObservation = {
  readonly actionId: string;
  readonly ok: boolean;
  readonly output?: string;
  readonly provenance: { readonly source: string; readonly trust: string };
};

export type VerificationOutcome = {
  readonly actionId: string;
  readonly status: "verified" | "refuted" | "unverified" | "stale";
  readonly evidenceIds: readonly string[];
};

/** One action result as seen by the kernel, never by the model unframed. */
export type ExecutionResult = {
  readonly actionId: string;
  readonly observation: ExecutionObservation;
  readonly verification: VerificationOutcome;
  readonly checkpoint?: CheckpointRef;
};

/** Interface for the runtime worker behind the Execution Protocol. */
export interface ExecutionProtocol {
  prepare(
    action: ExecutionAction,
    decision: PolicyDecision | null,
  ): ExecutionRequest | null;
  execute(request: ExecutionRequest): Promise<ExecutionResult>;
}
