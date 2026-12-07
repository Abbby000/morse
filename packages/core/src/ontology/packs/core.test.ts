import { describe, expect, test } from "bun:test";
import { CORE_PACK } from "./core";

const EXPECTED_TYPES = [
  "Session",
  "Goal",
  "Plan",
  "Action",
  "Observation",
  "Claim",
  "Evidence",
  "Actor",
  "TrustLabel",
] as const;

describe("core ontology pack", () => {
  test("declares every named type exactly once", () => {
    const names = CORE_PACK.entityTypes.map((entityType) => entityType.name);
    expect(names).toEqual([...EXPECTED_TYPES]);
    expect(new Set(names).size).toBe(names.length);
  });

  test("gives every declared type a description, capabilities, and constraints", () => {
    for (const entityType of CORE_PACK.entityTypes) {
      expect(entityType.description.trim()).not.toBe("");
      expect(entityType.capabilities.length).toBeGreaterThan(0);
      expect(entityType.constraints.length).toBeGreaterThan(0);
    }
  });
});
