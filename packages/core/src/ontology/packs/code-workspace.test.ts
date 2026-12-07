import { describe, expect, test } from "bun:test";
import { CODE_WORKSPACE_PACK } from "./code-workspace";
import { CORE_PACK } from "./core";

const EXPECTED_TYPES = [
  "File",
  "ReadReceipt",
  "Checkpoint",
  "CommandRun",
] as const;

const byName = (name: string) =>
  CODE_WORKSPACE_PACK.entityTypes.find(
    (entityType) => entityType.name === name,
  );

describe("code-workspace ontology pack", () => {
  test("builds on the core pack", () => {
    expect(CODE_WORKSPACE_PACK.extends).toBe(CORE_PACK.name);
  });

  test("declares the four types exactly once, each with preconditions", () => {
    const names = CODE_WORKSPACE_PACK.entityTypes.map(
      (entityType) => entityType.name,
    );
    expect(names).toEqual([...EXPECTED_TYPES]);
    expect(new Set(names).size).toBe(names.length);
    for (const entityType of CODE_WORKSPACE_PACK.entityTypes) {
      expect(entityType.description.trim()).not.toBe("");
      expect(entityType.preconditions.length).toBeGreaterThan(0);
    }
  });

  test("requires a fresh ReadReceipt before editing a file", () => {
    const preconditions = byName("File")?.preconditions ?? [];
    expect(
      preconditions.some((precondition) =>
        precondition.includes("ReadReceipt"),
      ),
    ).toBe(true);
  });

  test("requires a checkpoint snapshot before mutation", () => {
    const checkpoint = byName("Checkpoint")?.preconditions ?? [];
    expect(
      checkpoint.some((precondition) => precondition.includes("before")),
    ).toBe(true);
    expect(
      checkpoint.some((precondition) => precondition.includes("mutat")),
    ).toBe(true);
    const file = byName("File")?.preconditions ?? [];
    expect(
      file.some((precondition) => precondition.includes("checkpoint")),
    ).toBe(true);
  });
});
