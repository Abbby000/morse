/**
 * Dead-code gate: knip over the whole tree, ratcheted against
 * `scripts/knip-baseline.json`.
 *
 *   bun scripts/check-deadcode.ts                     check (disk state)
 *   bun scripts/check-deadcode.ts --write --tracked   record tracked debt
 *
 * Counts are per file and issue category (unused exports, types,
 * files, dependencies, …), so a category can only shrink: deleting
 * the dead export, de-exporting an internal type, or removing the
 * unused dependency all move a count down. Entry points and project
 * files live in `knip.json`; manual harness scripts are entries
 * there, not dead code. Run under the Bun runtime (`knip-bun`)
 * because the Node oxc parser path is unreliable in some hosts.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import {
  compareBaseline,
  countKeys,
  isRecord,
  readBaseline,
  serializeBaseline,
  type Baseline,
} from "./baseline";
import { gitTrackedFiles } from "./source-walk";

export const BASELINE_RELATIVE = join("scripts", "knip-baseline.json");

const CATEGORIES = [
  "binaries",
  "catalog",
  "catalogReferences",
  "dependencies",
  "devDependencies",
  "duplicates",
  "enumMembers",
  "exports",
  "files",
  "namespaceMembers",
  "optionalPeerDependencies",
  "subpaths",
  "types",
  "unlisted",
  "unresolved",
] as const;

export function countsFromReport(
  report: unknown,
  tracked: ReadonlySet<string> | undefined,
): Baseline {
  if (!isRecord(report)) {
    throw new Error("knip report is not a JSON object");
  }
  const issues = report["issues"];
  if (!Array.isArray(issues)) {
    throw new Error("knip report has no issues array");
  }
  const keys: string[] = [];
  for (const issue of issues) {
    if (!isRecord(issue)) continue;
    const file = issue["file"];
    if (typeof file !== "string") continue;
    if (tracked !== undefined && !tracked.has(file)) continue;
    for (const category of CATEGORIES) {
      const items = issue[category];
      if (!Array.isArray(items)) continue;
      for (let index = 0; index < items.length; index++) {
        keys.push(`${file}|${category}`);
      }
    }
  }
  return countKeys(keys);
}

function runKnip(root: string): string {
  const result = Bun.spawnSync({
    cmd: ["bunx", "knip-bun", "--reporter", "json"],
    cwd: root,
    stdout: "pipe",
    stderr: "pipe",
  });
  const stdout = new TextDecoder().decode(result.stdout);
  if (stdout.trim() === "") {
    const stderr = new TextDecoder().decode(result.stderr);
    throw new Error(
      `knip produced no report (exit ${result.exitCode}): ${stderr.trim()}`,
    );
  }
  return stdout;
}

if (import.meta.main) {
  const root = resolve(import.meta.dir, "..");
  const args = process.argv.slice(2);
  const tracked = args.includes("--tracked")
    ? gitTrackedFiles(root)
    : undefined;
  const report: unknown = JSON.parse(runKnip(root));
  const counts = countsFromReport(report, tracked);
  const baselinePath = join(root, BASELINE_RELATIVE);

  if (args.includes("--write")) {
    writeFileSync(baselinePath, serializeBaseline(counts));
    const recorded = Object.values(counts).reduce((sum, n) => sum + n, 0);
    console.log(
      `wrote ${BASELINE_RELATIVE}: ${recorded} issue(s) in ${Object.keys(counts).length} file|category bucket(s)${args.includes("--tracked") ? " (tracked files only)" : ""}`,
    );
    process.exit(0);
  }

  if (!existsSync(baselinePath)) {
    console.error(
      `missing ${BASELINE_RELATIVE}; run: bun scripts/check-deadcode.ts --write --tracked`,
    );
    process.exit(1);
  }
  const baseline = readBaseline(
    readFileSync(baselinePath, "utf8"),
    BASELINE_RELATIVE,
  );
  const { violations, shrunk } = compareBaseline(baseline, counts);
  if (violations.length > 0) {
    console.error("dead-code violations (count grew or is new):");
    for (const violation of violations.slice(0, 50)) {
      console.error(`- ${violation}`);
    }
    if (violations.length > 50) {
      console.error(`- ...and ${violations.length - 50} more`);
    }
    console.error(
      "\nDelete the dead code or un-export it. Record only shrinkage with:",
    );
    console.error("  bun scripts/check-deadcode.ts --write --tracked");
    process.exit(1);
  }
  const total = Object.values(counts).reduce((sum, n) => sum + n, 0);
  console.log(
    `deadcode ok (${total} baselined issue(s) in ${Object.keys(counts).length} bucket(s))`,
  );
  if (shrunk.length > 0) {
    console.log(
      `baseline can shrink (${shrunk.length} bucket(s)); run: bun scripts/check-deadcode.ts --write --tracked`,
    );
  }
}
