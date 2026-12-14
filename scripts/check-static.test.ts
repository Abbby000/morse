import { expect, test } from "bun:test";
import { GATES, selectGates, unknownGateNames } from "./check-static";

test("gate names are unique and cover the core checks", () => {
  const names = GATES.map((gate) => gate.name);
  expect(new Set(names).size).toBe(names.length);
  for (const required of ["types", "lint", "hygiene", "comments", "readmes", "cycles", "deadcode", "secrets", "api", "burndown", "diff-size", "test-accompaniment", "hooks"]) {
    expect(names).toContain(required);
  }
});

test("selectGates filters by name and keeps declared order", () => {
  const selected = selectGates(GATES, ["secrets", "lint"]).map(
    (gate) => gate.name,
  );
  expect(selected).toEqual(["lint", "secrets"]);
  expect(selectGates(GATES, [])).toHaveLength(GATES.length);
});

test("unknownGateNames flags typos instead of silently skipping", () => {
  expect(unknownGateNames(GATES, ["lint", "lnt"])).toEqual(["lnt"]);
  expect(unknownGateNames(GATES, ["lint"])).toEqual([]);
});

test("the fmt gate is marked windows-skipped", () => {
  const fmt = GATES.find((gate) => gate.name === "fmt");
  expect(fmt?.skipOnWindows).toBe(true);
});
