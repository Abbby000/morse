import type { CapabilityId } from "./ids";

export type CapabilityScope = "fs" | "shell" | "network" | "model" | "skill";

export type Capability = {
  readonly id: CapabilityId;
  readonly scope: CapabilityScope;
  readonly description: string;
};

export type CapabilityGrant = {
  readonly capability: Capability;
  readonly allowed: boolean;
};
