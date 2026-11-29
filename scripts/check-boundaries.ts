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
const ADAPTERS = resolve(PACKAGES, "adapters");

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

function packageDirectories(): string[] {
  const dirs: string[] = [];
  for (const entry of readdirSync(PACKAGES, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    if (entry.name === "adapters") continue;
    dirs.push(resolve(PACKAGES, entry.name));
  }
  for (const entry of readdirSync(ADAPTERS, { withFileTypes: true })) {
    if (entry.isDirectory()) dirs.push(resolve(ADAPTERS, entry.name));
  }
  return dirs;
}

const UI = resolve(PACKAGES, "ui");
const CONNECT_SRC = resolve(PACKAGES, "connect", "src");
const CORE_SRC = resolve(PACKAGES, "core", "src");
const CLI_SRC = resolve(PACKAGES, "cli", "src");

function uiRule(specifier: string, file: string): string | null {
  if (!specifier.startsWith(".")) {
    return `packages/ui may not import external module "${specifier}"`;
  }
  return leaves(specifier, file, UI);
}

function connectRule(specifier: string, file: string): string | null {
  if (specifier.startsWith(".")) return leaves(specifier, file, CONNECT_SRC);
  if (specifier.startsWith("node:") || specifier.startsWith("bun:"))
    return null;
  for (const name of ["@morse/core", "drizzle-orm", "zod"]) {
    if (isPackage(specifier, name)) return null;
  }
  return `packages/connect may not import "${specifier}"`;
}

function coreRule(specifier: string, file: string): string | null {
  for (const name of [
    "@morse/ui",
    "@morse/cli",
    "@morse/connect",
    "@morse/adapters-codex",
    "@morse/adapters-local",
    "ink",
    "react",
  ]) {
    if (isPackage(specifier, name)) {
      return `packages/core may not import "${specifier}"`;
    }
  }
  return leaves(specifier, file, CORE_SRC);
}

function cliRule(specifier: string, file: string): string | null {
  for (const name of [
    "@morse/core",
    "@morse/connect",
    "@morse/adapters-codex",
    "@morse/adapters-local",
  ]) {
    if (specifier.startsWith(`${name}/`)) {
      return `packages/cli may not deep import "${specifier}", use the package entry`;
    }
  }
  return leaves(specifier, file, CLI_SRC);
}

function adapterRule(
  name: string,
  src: string,
  specifier: string,
  file: string,
): string | null {
  if (
    !specifier.startsWith(".") &&
    !specifier.startsWith("node:") &&
    !isPackage(specifier, name) &&
    !isPackage(specifier, "@morse/core")
  ) {
    return `${name} may only import @morse/core and node builtins, not "${specifier}"`;
  }
  return leaves(specifier, file, src);
}

const ADAPTER_NAMES = new Set([
  "@morse/adapters-codex",
  "@morse/adapters-local",
]);

const violations: string[] = [];
for (const dir of packageDirectories()) {
  let name: string;
  try {
    const manifest = JSON.parse(
      readFileSync(resolve(dir, "package.json"), "utf8"),
    ) as { name?: string };
    if (!manifest.name) continue;
    name = manifest.name;
  } catch {
    continue;
  }

  let rule: Rule;
  if (name === "@morse/ui") {
    rule = uiRule;
  } else if (name === "@morse/connect") {
    rule = connectRule;
  } else if (name === "@morse/core") {
    rule = coreRule;
  } else if (name === "@morse/cli") {
    rule = cliRule;
  } else if (ADAPTER_NAMES.has(name)) {
    const src = resolve(dir, "src");
    rule = (specifier, file) => adapterRule(name, src, specifier, file);
  } else {
    continue;
  }

  const src = resolve(dir, "src");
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
