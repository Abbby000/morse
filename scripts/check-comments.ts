/**
 * Comment-count gate: production source carries no comments, and the
 * recorded legacy counts may only shrink.
 *
 *   bun scripts/check-comments.ts              whole repo, ratchet
 *   bun scripts/check-comments.ts {files}      staged files (lefthook)
 *   bun scripts/check-comments.ts --write      record today's counts
 *
 * Scope is every non-test TypeScript file under an app or package
 * `src/`. Tests are out of scope. A comment is a line whose comment
 * text is not empty, so a trailing comment counts. Two forms stay
 * allowed because another rule requires them: a lint suppression
 * reason (`-- because…`) and a `typed-ok:` marker.
 *
 * `--write` refuses to record a count that grew. Edit the baseline only
 * in review, and only downward.
 */
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { join, relative, resolve, sep } from "node:path";
import {
  compareBaseline,
  readBaseline,
  serializeBaseline,
  type Baseline,
} from "./baseline";
import { scan } from "./check-hygiene";

export const COMMENT_BASELINE_RELATIVE = join(
  "scripts",
  "comment-baseline.json",
);

const CODE_EXT = /\.(ts|tsx|mts|cts)$/;
const TEST_FILE = /\.test\.(ts|tsx|mts|cts)$/;
const IGNORED_DIRS = new Set(["node_modules", "dist", ".git", ".agents"]);
const REQUIRED_COMMENT = /(?:eslint-disable|typed-ok)\b|-- because/;

/** Comment lines a file holds, minus the two required-marker forms. */
export function countCommentLines(source: string): number {
  let count = 0;
  for (const line of scan(source).comments.split("\n")) {
    const text = line.trim();
    if (text === "") continue;
    if (REQUIRED_COMMENT.test(text)) continue;
    count++;
  }
  return count;
}

function repositoryPath(root: string, absolute: string): string {
  return relative(root, absolute).split(sep).join("/");
}

/** Production source files under an app or package `src/`, repo-relative. */
export function sourceFiles(root: string): readonly string[] {
  const files: string[] = [];
  const walk = (directory: string): void => {
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      if (IGNORED_DIRS.has(entry.name)) continue;
      const absolute = join(directory, entry.name);
      if (entry.isDirectory()) {
        walk(absolute);
      } else if (CODE_EXT.test(entry.name) && !TEST_FILE.test(entry.name)) {
        const path = repositoryPath(root, absolute);
        if (path.includes("/src/")) files.push(path);
      }
    }
  };
  for (const top of ["apps", "packages"]) {
    const directory = join(root, top);
    if (existsSync(directory)) walk(directory);
  }
  return files.sort();
}

/** Current comment counts keyed by repo-relative file path. */
export function commentCounts(
  root: string,
  files: readonly string[] = sourceFiles(root),
): Baseline {
  const counts: Record<string, number> = {};
  for (const file of files) {
    const absolute = resolve(root, file);
    if (!existsSync(absolute)) continue;
    if (!statSync(absolute).isFile()) continue;
    const count = countCommentLines(readFileSync(absolute, "utf8"));
    if (count > 0) counts[file] = count;
  }
  return counts;
}

export function commentGrowth(
  baseline: Baseline,
  current: Baseline,
): readonly string[] {
  return compareBaseline(baseline, current).violations;
}

function total(counts: Baseline): number {
  let sum = 0;
  for (const value of Object.values(counts)) sum += value;
  return sum;
}

function readBaselineFile(path: string): Baseline | null {
  if (!existsSync(path)) return null;
  return readBaseline(readFileSync(path, "utf8"), COMMENT_BASELINE_RELATIVE);
}

if (import.meta.main) {
  const root = resolve(import.meta.dir, "..");
  const fileArgs = process.argv
    .slice(2)
    .filter((arg) => !arg.startsWith("--"))
    .map((file) => file.replace(/\\/g, "/").replace(/^\.\//, ""));
  const current = commentCounts(
    root,
    fileArgs.length > 0 ? fileArgs : undefined,
  );
  const baselinePath = join(root, COMMENT_BASELINE_RELATIVE);
  const baseline = readBaselineFile(baselinePath);

  if (process.argv.includes("--write")) {
    if (baseline !== null) {
      const grown = commentGrowth(baseline, current);
      if (grown.length > 0) {
        console.error("comments: refusing to record growth:");
        for (const violation of grown) console.error(`- ${violation}`);
        process.exit(1);
      }
    }
    writeFileSync(baselinePath, serializeBaseline(current));
    console.log(`wrote ${COMMENT_BASELINE_RELATIVE}: ${total(current)} line(s)`);
    process.exit(0);
  }

  if (baseline === null) {
    console.error(
      `comments: missing ${COMMENT_BASELINE_RELATIVE}. Run: bun scripts/check-comments.ts --write`,
    );
    process.exit(1);
  }

  const violations = commentGrowth(baseline, current);
  if (violations.length > 0) {
    console.error("comments: new comment debt:");
    for (const violation of violations) console.error(`- ${violation}`);
    console.error(
      "\nDelete the comment, or move the reason into the folder README.",
    );
    process.exit(1);
  }
  console.log(
    `comments ok (${total(current)} recorded line(s) in ${Object.keys(current).length} file(s))`,
  );
}
