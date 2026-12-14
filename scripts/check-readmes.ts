/**
 * README gate: every folder under an app or package `src/` has a
 * README.md, and the recorded legacy gaps may only shrink.
 *
 *   bun scripts/check-readmes.ts            whole repo, ratchet
 *   bun scripts/check-readmes.ts --write    record today's gaps
 *
 * A README names the folder owner, its files, and its rules, so an
 * agent that reads the tree before it edits code finds the context it
 * needs. A folder that holds no code still needs one when it holds a
 * fixture or a data set an agent must interpret.
 *
 * `--write` refuses to record a gap that grew. Edit the baseline only
 * in review, and only downward.
 */
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, relative, resolve, sep } from "node:path";
import {
  compareBaseline,
  readBaseline,
  serializeBaseline,
  type Baseline,
} from "./baseline";

export const README_BASELINE_RELATIVE = join(
  "scripts",
  "readme-baseline.json",
);

const IGNORED_DIRS = new Set(["node_modules", "dist", ".git", ".agents"]);
const README = "README.md";

function repositoryPath(root: string, absolute: string): string {
  return relative(root, absolute).split(sep).join("/");
}

function collectSrcFolders(directory: string, into: string[]): void {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    if (!entry.isDirectory() || IGNORED_DIRS.has(entry.name)) continue;
    const absolute = join(directory, entry.name);
    if (entry.name === "src") {
      collectFoldersBelow(absolute, into);
    } else {
      collectSrcFolders(absolute, into);
    }
  }
}

function collectFoldersBelow(directory: string, into: string[]): void {
  into.push(directory);
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    if (!entry.isDirectory() || IGNORED_DIRS.has(entry.name)) continue;
    collectFoldersBelow(join(directory, entry.name), into);
  }
}

/** Every folder at or under an app or package `src/`, repo-relative. */
export function srcFolders(root: string): readonly string[] {
  const folders: string[] = [];
  for (const top of ["apps", "packages"]) {
    const directory = join(root, top);
    if (!existsSync(directory)) continue;
    const found: string[] = [];
    collectSrcFolders(directory, found);
    folders.push(...found.map((absolute) => repositoryPath(root, absolute)));
  }
  return folders.sort();
}

/** Folders without a README, as baseline keys. */
export function missingReadmes(
  root: string,
  folders: readonly string[] = srcFolders(root),
): Baseline {
  const missing: Record<string, number> = {};
  for (const folder of folders) {
    if (!existsSync(join(root, folder, README))) missing[folder] = 1;
  }
  return missing;
}

export function readmeGrowth(
  baseline: Baseline,
  current: Baseline,
): readonly string[] {
  return compareBaseline(baseline, current).violations;
}

function readBaselineFile(path: string): Baseline | null {
  if (!existsSync(path)) return null;
  return readBaseline(readFileSync(path, "utf8"), README_BASELINE_RELATIVE);
}

if (import.meta.main) {
  const root = resolve(import.meta.dir, "..");
  const folders = srcFolders(root);
  const current = missingReadmes(root, folders);
  const baselinePath = join(root, README_BASELINE_RELATIVE);
  const baseline = readBaselineFile(baselinePath);

  if (process.argv.includes("--write")) {
    if (baseline !== null) {
      const grown = readmeGrowth(baseline, current);
      if (grown.length > 0) {
        console.error("readmes: refusing to record growth:");
        for (const violation of grown) console.error(`- ${violation}`);
        process.exit(1);
      }
    }
    writeFileSync(baselinePath, serializeBaseline(current));
    console.log(
      `wrote ${README_BASELINE_RELATIVE}: ${Object.keys(current).length} folder(s)`,
    );
    process.exit(0);
  }

  if (baseline === null) {
    console.error(
      `readmes: missing ${README_BASELINE_RELATIVE}. Run: bun scripts/check-readmes.ts --write`,
    );
    process.exit(1);
  }

  const violations = readmeGrowth(baseline, current);
  if (violations.length > 0) {
    console.error("readmes: folders with no README.md:");
    for (const violation of violations) console.error(`- ${violation}`);
    console.error(
      "\nAdd a README that names the folder owner, its files, and its rules.",
    );
    process.exit(1);
  }
  console.log(
    `readmes ok (${folders.length - Object.keys(current).length}/${folders.length} folder(s) documented)`,
  );
}
