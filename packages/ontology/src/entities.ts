import { entityId, fileEntityId, normalizePath, type EntityId } from "./ids";
import type { Entity, Provenance } from "./types";

function makeEntity(
  type: string,
  key: string,
  props: Record<string, unknown>,
  provenance: Provenance,
): Entity {
  const id: EntityId | null = entityId(`${type}:${key}`);
  if (id === null) {
    throw new Error(`invalid ${type} entity key: ${key}`);
  }
  return { id, type, props, provenance };
}

export function goalEntity(input: {
  readonly key: string;
  readonly text: string;
  readonly provenance?: Provenance;
}): Entity {
  return makeEntity(
    "Goal",
    input.key,
    { text: input.text },
    input.provenance ?? { source: "user", trust: "user" },
  );
}

export type PlanStepState = "pending" | "eligible" | "ready" | "done" | "blocked";

export function planStepEntity(input: {
  readonly key: string;
  readonly order: number;
  readonly state: PlanStepState;
  readonly description?: string;
  readonly requires?: readonly string[];
  readonly provenance?: Provenance;
}): Entity {
  const props: Record<string, unknown> = {
    order: input.order,
    state: input.state,
  };
  if (input.description !== undefined) props["description"] = input.description;
  if (input.requires !== undefined) props["requires"] = [...input.requires];
  // Model-generated plans carry model-generated trust so they never act as instructions.
  return makeEntity(
    "PlanStep",
    input.key,
    props,
    input.provenance ?? { source: "model", trust: "model-generated" },
  );
}

export function fileEntity(input: {
  readonly path: string;
  readonly hash?: string;
  readonly provenance?: Provenance;
}): Entity {
  const id = fileEntityId(input.path);
  if (id === null) {
    throw new Error(`invalid File entity path: ${input.path}`);
  }
  const normalized = normalizePath(input.path);
  const props: Record<string, unknown> = { path: normalized };
  if (input.hash !== undefined) props["hash"] = input.hash;
  return {
    id,
    type: "File",
    props,
    provenance: input.provenance ?? { source: "fs", trust: "tool-data" },
  };
}

export function readReceiptEntity(input: {
  readonly key?: string;
  readonly path: string;
  readonly hash: string;
  readonly provenance?: Provenance;
}): Entity {
  const normalized = normalizePath(input.path);
  const key = input.key ?? normalized;
  return makeEntity(
    "ReadReceipt",
    key,
    { path: normalized, hash: input.hash },
    input.provenance ?? { source: "read", trust: "tool-data" },
  );
}

export function checkpointEntity(input: {
  readonly key: string;
  readonly path: string;
  readonly snapshotRef: string;
  readonly provenance?: Provenance;
}): Entity {
  const normalized = normalizePath(input.path);
  return makeEntity(
    "Checkpoint",
    input.key,
    { path: normalized, snapshotRef: input.snapshotRef },
    input.provenance ?? { source: "checkpoint", trust: "tool-data" },
  );
}

export function commandRunEntity(input: {
  readonly key: string;
  readonly command: string;
  readonly exitCode: number;
  readonly provenance?: Provenance;
}): Entity {
  return makeEntity(
    "CommandRun",
    input.key,
    { command: input.command, exitCode: input.exitCode },
    input.provenance ?? { source: "bash", trust: "tool-data" },
  );
}

export function claimEntity(input: {
  readonly key: string;
  readonly subject: string;
  readonly evidenceIds?: readonly string[];
  readonly provenance?: Provenance;
}): Entity {
  return makeEntity(
    "Claim",
    input.key,
    {
      subject: input.subject,
      evidenceIds: [...(input.evidenceIds ?? [])],
    },
    input.provenance ?? { source: "user", trust: "user" },
  );
}

export function evidenceEntity(input: {
  readonly key: string;
  readonly subject: string;
  readonly exitCode: number;
  readonly at: number;
  readonly claimId?: string;
  readonly provenance?: Provenance;
}): Entity {
  const props: Record<string, unknown> = {
    subject: input.subject,
    exitCode: input.exitCode,
    at: input.at,
  };
  if (input.claimId !== undefined) props["claimId"] = input.claimId;
  return makeEntity(
    "Evidence",
    input.key,
    props,
    input.provenance ?? { source: "tool", trust: "tool-data" },
  );
}
