/**
 * Test-accompaniment gate: a package whose production sources gain
 * or change lines must change tests in the same package. Pure
 * deletions (dead code, unused imports) are exempt: removing code
 * cannot break behavior the remaining tests do not cover, and the
 * test-integrity gate separately forbids deleting tests. Docs,
 * generated files, and test-harness sketches never count as
 * production changes.
 *
 *   bun scripts/check-test-accompaniment.ts [--base <ref>]
 */
import { resolve } from "node:path";
import {
  changedFiles,
  isGeneratedPath,
  resolveBase,
  type ChangedFile,
} from "./changed-files";

const PRODUCTION_SRC =
  /^(apps\/[^/]+\/src\/|packages\/(?:[^/]+\/src\/|adapters\/[^/]+\/src\/))/;
const SOURCE_FILE = /\.(ts|tsx)$/;
const TEST_FILE = /\.test\.(ts|tsx)$/;

/** Owning package directory for a source path, or null outside packages. */
export function packageOf(path: string): string | null {
  const adapters = /^packages\/adapters\/[^/]+\//.exec(path);
  if (adapters !== null) return adapters[0].slice(0, -1);
  const match = /^(apps\/[^/]+|packages\/[^/]+)\//.exec(path);
  return match === null ? null : (match[1] ?? null);
}

export function isProductionSource(path: string): boolean {
  return (
    PRODUCTION_SRC.test(path) &&
    SOURCE_FILE.test(path) &&
    !TEST_FILE.test(path) &&
    !path.includes("/test-harness/") &&
    !path.endsWith(".d.ts")
  );
}

export function isTestChange(path: string): boolean {
  return TEST_FILE.test(path);
}

/** Packages with production changes but no accompanying test change. */
export function accompanimentViolations(
  files: readonly ChangedFile[],
): readonly string[] {
  const changedPackages = new Set<string>();
  const testedPackages = new Set<string>();
  for (const file of files) {
    if (isGeneratedPath(file.path)) continue;
    const owner = packageOf(file.path);
    if (owner === null) continue;
    if (isTestChange(file.path)) testedPackages.add(owner);
    if (
      isProductionSource(file.path) &&
      file.status !== "deleted" &&
      file.added > 0
    ) {
      changedPackages.add(owner);
    }
  }
  const violations: string[] = [];
  for (const owner of [...changedPackages].sort()) {
    if (!testedPackages.has(owner)) {
      violations.push(
        `${owner}: production sources changed without a test change in the same package`,
      );
    }
  }
  return violations;
}

function parseBaseArg(args: readonly string[]): string | undefined {
  const at = args.indexOf("--base");
  return at >= 0 ? args[at + 1] : undefined;
}

if (import.meta.main) {
  const root = resolve(import.meta.dir, "..");
  const args = process.argv.slice(2);
  const base = resolveBase(root, parseBaseArg(args));
  const files = changedFiles(root, base);
  const violations = accompanimentViolations(files);
  if (violations.length > 0) {
    console.error("test-accompaniment violations:");
    for (const violation of violations) console.error(`- ${violation}`);
    console.error(
      "\nAdd or extend tests in the same package as the production change, in this same diff.",
    );
    process.exit(1);
  }
  console.log(`test-accompaniment ok (vs ${base})`);
}
