import { capabilityId, type CapabilityId } from "./ids";
import type { CapabilityRegistry } from "./registry";
import type { Capability, CapabilityGrant } from "./types";

export type CapabilityCatalogEntry<T> = {
  readonly capability: Capability;
  readonly load: () => T;
};

export type ResolvedCapabilityCatalogEntry<T> = {
  readonly capability: Capability;
  readonly value: T;
};

export type CapabilityCeiling = CapabilityRegistry | readonly CapabilityGrant[];

function isCapabilityRegistry(
  ceiling: CapabilityCeiling,
): ceiling is CapabilityRegistry {
  return !Array.isArray(ceiling);
}

export type CapabilityCatalog<T> = {
  readonly register: (entry: CapabilityCatalogEntry<T>) => void;
  readonly resolve: (
    id: CapabilityId | string,
  ) => ResolvedCapabilityCatalogEntry<T>;
  readonly resolveWithinCeiling: (
    ceiling: CapabilityCeiling,
  ) => readonly ResolvedCapabilityCatalogEntry<T>[];
  readonly list: () => readonly Capability[];
};

export function createCapabilityCatalog<T>(
  initial: readonly CapabilityCatalogEntry<T>[] = [],
): CapabilityCatalog<T> {
  const entries = new Map<CapabilityId, CapabilityCatalogEntry<T>>();
  const add = (entry: CapabilityCatalogEntry<T>): void => {
    const id = capabilityId(entry.capability.id);
    if (id === null) {
      throw new Error(`invalid capability id "${entry.capability.id}"`);
    }
    if (entries.has(id)) {
      throw new Error(`duplicate capability id "${id}"`);
    }
    entries.set(id, { ...entry, capability: { ...entry.capability, id } });
  };

  for (const entry of initial) add(entry);

  const resolveEntry = (
    entry: CapabilityCatalogEntry<T>,
  ): ResolvedCapabilityCatalogEntry<T> => ({
    capability: entry.capability,
    value: entry.load(),
  });

  return {
    register: add,
    resolve: (rawId) => {
      const id = capabilityId(rawId);
      const entry = id === null ? undefined : entries.get(id);
      if (entry === undefined) {
        throw new Error(`unknown capability id "${rawId}"`);
      }
      return resolveEntry(entry);
    },
    resolveWithinCeiling: (ceiling) => {
      const allowed = new Set<CapabilityId>(
        !isCapabilityRegistry(ceiling)
          ? ceiling
              .filter((grant) => grant.allowed)
              .map((grant) => capabilityId(grant.capability.id))
              .filter((id) => id !== null)
          : ceiling.ids().filter((id) => ceiling.allows(id)),
      );
      return [...entries.values()]
        .filter((entry) => allowed.has(entry.capability.id))
        .map(resolveEntry);
    },
    list: () => [...entries.values()].map((entry) => entry.capability),
  };
}
