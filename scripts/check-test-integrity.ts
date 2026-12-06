import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";

/**
 * Test-integrity gate: a test file or test case that existed when the
 * baseline was taken may not quietly disappear. The baseline manifest
 * (`test-integrity-baseline.json`) starts from the test files at the base
 * commit plus every test file added since, each with its test-call count.
 * Removing a listed file, or lowering its count, fails the check.
 * New test files are welcome and need no manifest entry.
 */

export type TestManifest = {
  generatedFrom: string;
  files: Readonly<Record<string, number>>;
};

const MANIFEST_NAME = "test-integrity-baseline.json";
const SKIP_DIRS = new Set(["node_modules", ".git", "dist"]);

export function countTests(source: string): number {
  const codeOnly = source.replace(/\/\/.*$/gm, "");
  const matches = codeOnly.match(
    /\b(?:test|it)(?:\s*\.\s*(?:each|only|skip|concurrent|todo|fails))*\s*\(/g,
  );
  return matches === null ? 0 : matches.length;
}

export function checkTestIntegrity(
  manifest: TestManifest,
  current: ReadonlyMap<string, number>,
): string[] {
  const violations: string[] = [];
  for (const [path, baseline] of Object.entries(manifest.files)) {
    const now = current.get(path);
    if (now === undefined) {
      violations.push(`${path}: listed test file is missing`);
    } else if (now < baseline) {
      violations.push(`${path}: test count fell from ${baseline} to ${now}`);
    }
  }
  return violations;
}

function isTestFile(name: string): boolean {
  return /\.test\.tsx?$/.test(name);
}

export function scanCurrentTests(rootDir: string): Map<string, number> {
  const found = new Map<string, number>();
  const walk = (dir: string): void => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (entry.isDirectory()) {
        if (!SKIP_DIRS.has(entry.name)) walk(join(dir, entry.name));
      } else if (isTestFile(entry.name)) {
        const full = join(dir, entry.name);
        found.set(
          relative(rootDir, full).replace(/\\/g, "/"),
          countTests(readFileSync(full, "utf8")),
        );
      }
    }
  };
  walk(rootDir);
  return found;
}

function baselineFilesAt(ref: string, rootDir: string): Map<string, number> {
  const listing = execFileSync("git", ["ls-tree", "-r", "--name-only", ref], {
    cwd: rootDir,
    encoding: "utf8",
  });
  const found = new Map<string, number>();
  for (const path of listing.split("\n").filter(isTestFile)) {
    const source = execFileSync("git", ["show", `${ref}:${path}`], {
      cwd: rootDir,
      encoding: "utf8",
    });
    found.set(path, countTests(source));
  }
  return found;
}

export function buildManifest(ref: string, rootDir: string): TestManifest {
  const current = scanCurrentTests(rootDir);
  const files = new Map<string, number>();
  // Keep the baseline count for paths still at the same location. Files
  // that moved since the base commit re-enter below at their new path
  // with their current count, so moves are not reported as deletions.
  for (const [path, count] of baselineFilesAt(ref, rootDir)) {
    if (current.has(path)) files.set(path, count);
  }
  for (const [path, count] of current) {
    if (!files.has(path)) files.set(path, count);
  }
  const sorted: Record<string, number> = {};
  for (const path of [...files.keys()].sort()) {
    const count = files.get(path);
    if (count !== undefined) sorted[path] = count;
  }
  return { generatedFrom: ref, files: sorted };
}

export function readManifest(rootDir: string): TestManifest {
  const text = readFileSync(join(rootDir, MANIFEST_NAME), "utf8");
  const parsed: unknown = JSON.parse(text);
  if (parsed === null || typeof parsed !== "object") {
    throw new Error(`${MANIFEST_NAME} is not a JSON object`);
  }
  const files: Record<string, number> = {};
  let generatedFrom = "";
  for (const [key, value] of Object.entries(parsed)) {
    const entry: unknown = value;
    if (key === "generatedFrom" && typeof entry === "string") {
      generatedFrom = entry;
    }
    if (key === "files" && entry !== null && typeof entry === "object") {
      for (const [path, count] of Object.entries(entry)) {
        const entryCount: unknown = count;
        if (typeof entryCount === "number") files[path] = entryCount;
      }
    }
  }
  return { generatedFrom, files };
}

if (import.meta.main) {
  const rootDir = process.cwd();
  const manifestPath = join(import.meta.dir, MANIFEST_NAME);
  if (process.argv.includes("--write")) {
    const manifest = buildManifest("ba909fb", rootDir);
    writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
    console.log(
      `wrote ${MANIFEST_NAME}: ${Object.keys(manifest.files).length} test files from ba909fb plus additions`,
    );
    process.exit(0);
  }
  if (!existsSync(manifestPath)) {
    console.error(
      `missing ${MANIFEST_NAME}; run: bun scripts/check-test-integrity.ts --write`,
    );
    process.exit(1);
  }
  const violations = checkTestIntegrity(
    readManifest(import.meta.dir),
    scanCurrentTests(rootDir),
  );
  if (violations.length > 0) {
    console.error("test-integrity violations:");
    for (const violation of violations) console.error(`- ${violation}`);
    process.exit(1);
  }
  console.log("test-integrity: ok");
}
