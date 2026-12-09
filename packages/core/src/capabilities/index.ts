export { capabilityId, toolCapabilityId, type CapabilityId } from "./ids";
export type { Capability, CapabilityGrant, CapabilityScope } from "./types";
export { createCapabilityRegistry, type CapabilityRegistry } from "./registry";
export {
  createCapabilityCatalog,
  type CapabilityCatalog,
  type CapabilityCatalogEntry,
  type CapabilityCeiling,
  type ResolvedCapabilityCatalogEntry,
} from "./catalog";
