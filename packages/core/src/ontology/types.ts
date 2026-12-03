import type { EntityId } from "./ids";

/** Trust labels follow the safety model in ARCHITECTURE §12.2. */
export const TRUST_LABELS = [
  "system",
  "user",
  "project",
  "model-generated",
  "tool-data",
  "external",
] as const;

export type TrustLabel = (typeof TRUST_LABELS)[number];

/** Only these labels may supply instructions; the rest are data only. */
export function canActAsInstruction(label: TrustLabel): boolean {
  return label === "system" || label === "user" || label === "project";
}

/** Where a fact or text span came from, and how far it can be trusted. */
export type Provenance = {
  readonly source: string;
  readonly trust: TrustLabel;
};

/** A typed node in the session-scoped world model (ARCHITECTURE §6.2). */
export type Entity = {
  readonly id: EntityId;
  readonly type: string;
  readonly props: Readonly<Record<string, unknown>>;
  readonly provenance: Provenance;
};

/** A typed edge between two entities, with its own provenance. */
export type Relation = {
  readonly name: string;
  readonly from: EntityId;
  readonly to: EntityId;
  readonly provenance: Provenance;
};
