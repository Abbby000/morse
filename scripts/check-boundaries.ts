/**
 * Checks that each package imports only what its layer allows.
 *
 *   bun scripts/check-boundaries.ts
 *
 * The gate reads production sources, not tests, because the boundary is about
 * what ships in the package.
 */
import { readdirSync, readFileSync } from "node:fs";
import { dirname, relative, resolve, sep } from "node:path";

const ROOT = resolve(import.meta.dir, "..");
const PACKAGES = resolve(ROOT, "packages");

type Rule = (specifier: string, file: string) => string | null;
type Import = { specifier: string; line: number };

const IMPORT_PATTERNS = [
  /\bimport\s+(?:type\s+)?(?:[^"'();]*?\s+from\s+)?["']([^"']+)["']/g,
  /\bexport\s+(?:type\s+)?[^"'();]*?\s+from\s+["']([^"']+)["']/g,
  /\bimport\s*\(\s*["']([^"']+)["']\s*\)/g,
];

function importsOf(source: string): Import[] {
  const imports: Import[] = [];
  for (const pattern of IMPORT_PATTERNS) {
    pattern.lastIndex = 0;
    for (const match of source.matchAll(pattern)) {
      const specifier = match[1];
      if (specifier === undefined) continue;
      const line = source.slice(0, match.index).split("\n").length;
      imports.push({ specifier, line });
    }
  }
  return imports;
}

function sourceFiles(directory: string): string[] {
  const files: string[] = [];
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const path = resolve(directory, entry.name);
    if (entry.isDirectory()) {
      files.push(...sourceFiles(path));
    } else if (
      /\.(ts|tsx)$/.test(entry.name) &&
      !/\.test\.(ts|tsx)$/.test(entry.name)
    ) {
      files.push(path);
    }
  }
  return files;
}

function isPackage(specifier: string, name: string): boolean {
  return specifier === name || specifier.startsWith(`${name}/`);
}

function leaves(specifier: string, file: string, base: string): string | null {
  if (!specifier.startsWith(".")) return null;
  const target = resolve(dirname(file), specifier);
  if (target === base || target.startsWith(base + sep)) return null;
  return `relative import "${specifier}" leaves ${relative(ROOT, base).replace(/\\/g, "/")}`;
}

const UI = resolve(PACKAGES, "ui");
const CLI_SRC = resolve(PACKAGES, "cli", "src");

/** ui has no dependencies, so every bare specifier is a leak. */
function uiRule(specifier: string, file: string): string | null {
  if (!specifier.startsWith(".")) {
    return `packages/ui may not import external module "${specifier}"`;
  }
  return leaves(specifier, file, UI);
}

/** core must not depend on a presentation layer. */
function coreRule(specifier: string): string | null {
  for (const name of ["@morse/ui", "@morse/cli", "ink", "react"]) {
    if (isPackage(specifier, name)) {
      return `packages/core may not import "${specifier}"`;
    }
  }
  return null;
}

/** cli reaches core through its public entry point only. */
function cliRule(specifier: string, file: string): string | null {
  if (
    specifier === "@morse/core/src" ||
    specifier.startsWith("@morse/core/src/")
  ) {
    return `packages/cli may not deep import "${specifier}", use "@morse/core"`;
  }
  return leaves(specifier, file, CLI_SRC);
}

const RULES: Record<string, Rule> = {
  ui: uiRule,
  core: coreRule,
  cli: cliRule,
};

const violations: string[] = [];
for (const entry of readdirSync(PACKAGES, { withFileTypes: true })) {
  if (!entry.isDirectory()) continue;
  const rule = RULES[entry.name];
  if (!rule) continue;

  const src = resolve(PACKAGES, entry.name, "src");
  let files: string[];
  try {
    files = sourceFiles(src);
  } catch {
    continue;
  }

  for (const file of files) {
    const source = readFileSync(file, "utf8");
    for (const { specifier, line } of importsOf(source)) {
      const problem = rule(specifier, file);
      if (problem) {
        const path = relative(ROOT, file).replace(/\\/g, "/");
        violations.push(`${path}:${line}: ${problem}`);
      }
    }
  }
}

if (violations.length > 0) {
  for (const violation of violations) console.error(violation);
  console.error(`\n${violations.length} boundary violation(s).`);
  process.exit(1);
}
console.log("boundaries ok");
