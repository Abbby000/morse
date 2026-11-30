import { capabilityId, type CapabilityId } from "./ids";
import type { Capability, CapabilityGrant } from "./types";

export type CapabilityRegistry = {
  readonly register: (grant: CapabilityGrant) => void;
  readonly allows: (id: CapabilityId | string) => boolean;
  readonly list: () => readonly CapabilityGrant[];
  readonly ids: () => readonly CapabilityId[];
};

export function createCapabilityRegistry(
  initial: readonly CapabilityGrant[] = [],
): CapabilityRegistry {
  const grants = new Map<CapabilityId, CapabilityGrant>();
  const add = (grant: CapabilityGrant): void => {
    const id = capabilityId(grant.capability.id as string);
    if (id === null) {
      throw new Error(`invalid capability id "${grant.capability.id}"`);
    }
    if (grants.has(id)) {
      throw new Error(`duplicate capability id "${id}"`);
    }
    grants.set(id, { ...grant, capability: { ...grant.capability, id } });
  };

  for (const grant of initial) add(grant);

  return {
    register: add,
    allows: (id) => {
      const parsed = typeof id === "string" ? capabilityId(id) : id;
      return parsed !== null && grants.get(parsed)?.allowed === true;
    },
    list: () => [...grants.values()],
    ids: () => [...grants.keys()],
  };
}

export type { Capability, CapabilityGrant, CapabilityScope } from "./types";
export { capabilityId, type CapabilityId } from "./ids";
