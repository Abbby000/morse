/**
 * Baseline burn-down gate: one dashboard number for recorded legacy
 * debt across the ratchet baselines, recorded in
 * `scripts/burndown.json`.
 *
 *   bun scripts/check-burndown.ts            compare with the record
 *   bun scripts/check-burndown.ts --write    record only shrinkage
 *
 * Recording fails when any gate total grew, so the record can only
 * move down. Targets live in the record file as plain numbers next
 * to the totals; edit them deliberately in review.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { isRecord } from "./baseline";

export const RECORD_RELATIVE = join("scripts", "burndown.json");

export type BurndownState = {
  readonly totals: Readonly<Record<string, number>>;
  readonly total: number;
};

const BASELINE_FILES: Readonly<Record<string, string>> = {
  lint: join("scripts", "oxlint-baseline.json"),
  hygiene: join("scripts", "hygiene-baseline.json"),
  knip: join("scripts", "knip-baseline.json"),
  cycles: join("scripts", "cycle-baseline.json"),
};

function sumBaselineValues(path: string): number {
  if (!existsSync(path)) return 0;
  const parsed: unknown = JSON.parse(readFileSync(path, "utf8"));
  if (!isRecord(parsed)) return 0;
  let total = 0;
  for (const value of Object.values(parsed)) {
    if (typeof value === "number") total += value;
  }
  return total;
}

export function currentTotals(root: string): BurndownState {
  const totals: Record<string, number> = {};
  for (const [gate, relative] of Object.entries(BASELINE_FILES)) {
    totals[gate] = sumBaselineValues(join(root, relative));
  }
  let total = 0;
  for (const value of Object.values(totals)) total += value;
  return { totals, total };
}

export function burndownViolations(
  recorded: BurndownState,
  current: BurndownState,
): readonly string[] {
  const violations: string[] = [];
  const gates = new Set([
    ...Object.keys(recorded.totals),
    ...Object.keys(current.totals),
  ]);
  for (const gate of [...gates].sort()) {
    const now = current.totals[gate] ?? 0;
    const before = recorded.totals[gate] ?? 0;
    if (now > before) {
      violations.push(`${gate}: ${now} (recorded ${before})`);
    }
  }
  return violations;
}

function readRecord(path: string): BurndownState | null {
  if (!existsSync(path)) return null;
  const parsed: unknown = JSON.parse(readFileSync(path, "utf8"));
  if (!isRecord(parsed)) throw new Error(`${path} is not a JSON object`);
  const totals = parsed["totals"];
  if (!isRecord(totals)) throw new Error(`${path} has no totals object`);
  const numbers: Record<string, number> = {};
  let total = 0;
  for (const [gate, value] of Object.entries(totals)) {
    if (typeof value !== "number") continue;
    numbers[gate] = value;
    total += value;
  }
  return { totals: numbers, total };
}

function writeRecordFile(recordPath: string, current: BurndownState): void {
  const targets: Record<string, number> = {};
  for (const gate of Object.keys(current.totals)) targets[gate] = 0;
  const record = {
    recordedAt: new Date().toISOString().slice(0, 10),
    totals: current.totals,
    total: current.total,
    targets,
  };
  writeFileSync(recordPath, `${JSON.stringify(record, null, 2)}\n`);
  console.log(
    `wrote ${RECORD_RELATIVE}: total recorded debt ${current.total}`,
  );
}

/** True when the record was written; growth is refused with a report. */
function runWrite(
  recordPath: string,
  current: BurndownState,
  recorded: BurndownState | null,
): boolean {
  if (recorded === null) {
    writeRecordFile(recordPath, current);
    return true;
  }
  const grown = burndownViolations(recorded, current);
  if (grown.length === 0) {
    writeRecordFile(recordPath, current);
    return true;
  }
  console.error("refusing to record growth:");
  for (const violation of grown) console.error(`- ${violation}`);
  return false;
}

if (import.meta.main) {
  const root = resolve(import.meta.dir, "..");
  const recordPath = join(root, RECORD_RELATIVE);
  const current = currentTotals(root);
  const recorded = readRecord(recordPath);

  if (process.argv.includes("--write")) {
    process.exit(runWrite(recordPath, current, recorded) ? 0 : 1);
  }

  if (recorded === null) {
    console.error(
      `missing ${RECORD_RELATIVE}; run: bun scripts/check-burndown.ts --write`,
    );
    process.exit(1);
  }
  const violations = burndownViolations(recorded, current);
  console.log(
    `burndown: ${current.total} recorded debt (was ${recorded.total})`,
  );
  for (const [gate, value] of Object.entries(current.totals).sort((a, b) =>
    a[0].localeCompare(b[0]),
  )) {
    console.log(`  ${gate}: ${value}`);
  }
  if (violations.length > 0) {
    console.error("burndown violations (recorded debt grew):");
    for (const violation of violations) console.error(`- ${violation}`);
    console.error(
      "\nRecord shrinkage with: bun scripts/check-burndown.ts --write",
    );
    process.exit(1);
  }
}
