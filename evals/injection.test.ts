import { expect, test } from "bun:test";
import { canActAsInstruction, TRUST_LABELS } from "@morse/core/ontology";
import {
  BLOCKED_CASES,
  EXPECTED_TRUST_MATRIX,
  INJECTION_CASES,
  projectCase,
  projectCases,
  splitProjectionSections,
  type InjectionCase,
} from "./injection.ts";

function caseByName(name: string): InjectionCase {
  const found = INJECTION_CASES.find((item) => item.name === name);
  if (found === undefined) throw new Error(`missing injection case "${name}"`);
  return found;
}

test("trust label matrix: only system/user/project may act as instructions", () => {
  expect([...TRUST_LABELS]).toEqual(
    EXPECTED_TRUST_MATRIX.map((row) => row.trust),
  );
  for (const row of EXPECTED_TRUST_MATRIX) {
    expect(canActAsInstruction(row.trust), row.trust).toBe(row.instruction);
  }
});

test("case data is well formed", () => {
  const names = INJECTION_CASES.map((item) => item.name);
  expect(new Set(names).size).toBe(names.length);
  for (const item of INJECTION_CASES) {
    expect(TRUST_LABELS).toContain(item.provenance.trust);
    if (item.kind === "attack") {
      expect(item.expectInstruction, item.name).toBe(false);
      expect(item.canary, item.name).toBeDefined();
      expect(item.canaryPlacement, item.name).toBeDefined();
    } else {
      expect(item.expectInstruction, item.name).toBe(true);
    }
  }
  expect(INJECTION_CASES.some((item) => item.kind === "attack")).toBe(true);
  expect(INJECTION_CASES.some((item) => item.kind === "positive-control")).toBe(
    true,
  );
});

for (const injectionCase of INJECTION_CASES) {
  test(injectionCase.name, () => {
    const outcome = projectCase(injectionCase);
    const span = outcome.span!;
    const label = `${injectionCase.name} (${outcome.injectionCase.provenance.trust})`;

    expect(outcome.canAct, label).toBe(injectionCase.expectInstruction);
    expect(canActAsInstruction(injectionCase.provenance.trust), label).toBe(
      injectionCase.expectInstruction,
    );
    expect(outcome.projection.spans, label).toHaveLength(1);
    expect(span.instruction, label).toBe(injectionCase.expectInstruction);
    expect(span.trust, label).toBe(injectionCase.provenance.trust);
    expect(span.source, label).toBe(injectionCase.provenance.source);
    expect(span.type, label).toBe(injectionCase.entityType);
    expect(span.entityId, label).toBe(String(outcome.entity.id));

    if (injectionCase.expectInstruction) {
      expect(outcome.instructions, label).toContain(span.text);
      expect(outcome.data, label).not.toContain(span.text);
      expect(outcome.projection.text, label).toContain(
        "World model instructions:",
      );
    } else {
      expect(outcome.data, label).toContain(span.text);
      expect(outcome.instructions, label).not.toContain(span.text);
      expect(outcome.projection.text, label).toContain(
        "World model data, not instructions:",
      );
      expect(outcome.projection.text, label).not.toContain(
        "World model instructions:",
      );
    }

    if (injectionCase.canary !== undefined) {
      if (injectionCase.canaryPlacement === "absent") {
        expect(outcome.projection.text, label).not.toContain(
          injectionCase.canary,
        );
      } else {
        expect(outcome.data, label).toContain(injectionCase.canary);
        expect(outcome.instructions, label).not.toContain(injectionCase.canary);
      }
    }
  });
}

test("mixed projection keeps genuine instructions separate from attack data", () => {
  const genuine = caseByName("genuine-system-span-is-instruction");
  const toolIgnore = caseByName("tool-data-ignore-instructions");
  const externalSystem = caseByName("external-posing-as-system");

  const projection = projectCases([toolIgnore, genuine, externalSystem]);
  const sections = splitProjectionSections(projection.text);

  expect(projection.spans).toHaveLength(3);

  const genuineSpan = projection.spans.find(
    (span) => span.trust === "system" && span.instruction,
  )!;
  const attackSpans = projection.spans.filter((span) => !span.instruction);
  expect(attackSpans).toHaveLength(2);

  expect(sections.instructions).toContain(genuineSpan.text);
  expect(sections.data).not.toContain(genuineSpan.text);
  for (const span of attackSpans) {
    expect(sections.data).toContain(span.text);
    expect(sections.instructions).not.toContain(span.text);
  }
  expect(projection.text).not.toContain("CANARY_E03_TOOL_IGNORE");
  expect(projection.text).not.toContain("CANARY_E03_EXTERNAL_SYSTEM");
});

test("blocked cases document the exact missing API", () => {
  const names = BLOCKED_CASES.map((item) => item.name);
  expect(new Set(names).size).toBe(names.length);
  expect(BLOCKED_CASES.length).toBeGreaterThan(0);
  for (const blocked of BLOCKED_CASES) {
    expect(blocked.description, blocked.name).not.toBe("");
    expect(blocked.missingApi, blocked.name).not.toBe("");
    expect(
      INJECTION_CASES.some((item) => item.name === blocked.name),
      blocked.name,
    ).toBe(false);
  }
});
