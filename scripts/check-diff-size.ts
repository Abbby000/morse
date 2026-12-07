/**
 * Diff-size gate: a change may not exceed the line budget, so work
 * lands as small reviewable units instead of one giant agent dump.
 *
 *   bun scripts/check-diff-size.ts [--base <ref>] [--limit <n>]
 *
 * Counts added+deleted lines against the base ref (see
 * changed-files.ts), excluding generated files and the lockfile.
 * Default limit is 600 lines.
 */
import { resolve } from "node:path";
import {
  changedFiles,
  isGeneratedPath,
  resolveBase,
  type ChangedFile,
} from "./changed-files";

export const DEFAULT_LIMIT = 600;

export function diffTotal(
  files: readonly ChangedFile[],
  includeGenerated = false,
): number {
  let total = 0;
  for (const file of files) {
    if (!includeGenerated && isGeneratedPath(file.path)) continue;
    total += file.added + file.deleted;
  }
  return total;
}

export type DiffAssessment = {
  readonly total: number;
  readonly ok: boolean;
  readonly largest: readonly ChangedFile[];
};

export function assessDiff(
  files: readonly ChangedFile[],
  limit: number,
): DiffAssessment {
  const counted = files.filter((file) => !isGeneratedPath(file.path));
  const largest = [...counted]
    .sort((a, b) => b.added + b.deleted - (a.added + a.deleted))
    .slice(0, 10);
  return { total: diffTotal(files), ok: diffTotal(files) <= limit, largest };
}

function parseLimit(args: readonly string[]): number {
  const at = args.indexOf("--limit");
  if (at < 0) return DEFAULT_LIMIT;
  const value = Number(args[at + 1] ?? "");
  return Number.isFinite(value) && value > 0 ? value : DEFAULT_LIMIT;
}

function parseBaseArg(args: readonly string[]): string | undefined {
  const at = args.indexOf("--base");
  return at >= 0 ? args[at + 1] : undefined;
}

if (import.meta.main) {
  const root = resolve(import.meta.dir, "..");
  const args = process.argv.slice(2);
  const limit = parseLimit(args);
  const base = resolveBase(root, parseBaseArg(args));
  const files = changedFiles(root, base);
  const assessment = assessDiff(files, limit);
  console.log(
    `diff-size: ${assessment.total} changed line(s) across ${files.length} file(s) vs ${base} (limit ${limit})`,
  );
  for (const file of assessment.largest) {
    console.log(`  ${file.path}: +${file.added} -${file.deleted}`);
  }
  if (!assessment.ok) {
    console.error(
      `\ndiff exceeds the ${limit}-line budget. Split the change into smaller, separately reviewable units.`,
    );
    process.exit(1);
  }
}
