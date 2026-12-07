import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "bun:test";
import { burndownViolations, currentTotals } from "./check-burndown";

test("currentTotals sums the debt baselines and ignores missing files", () => {
  const root = mkdtempSync(join(tmpdir(), "morse-burndown-"));
  mkdirSync(join(root, "scripts"), { recursive: true });
  writeFileSync(
    join(root, "scripts", "oxlint-baseline.json"),
    JSON.stringify({ "a.ts|x": 3, "b.ts|y": 2 }),
  );
  writeFileSync(
    join(root, "scripts", "hygiene-baseline.json"),
    JSON.stringify({ "c.ts|typed": 4 }),
  );
  const state = currentTotals(root);
  expect(state.totals).toEqual({
    lint: 5,
    hygiene: 4,
    knip: 0,
    cycles: 0,
  });
  expect(state.total).toBe(9);
});

test("burndownViolations flags growth and allows shrinkage", () => {
  const recorded = { totals: { lint: 5, hygiene: 4 }, total: 9 };
  const shrunk = { totals: { lint: 3, hygiene: 4 }, total: 7 };
  expect(burndownViolations(recorded, shrunk)).toEqual([]);
  const grown = { totals: { lint: 6, hygiene: 4 }, total: 10 };
  expect(burndownViolations(recorded, grown)).toEqual([
    "lint: 6 (recorded 5)",
  ]);
});
