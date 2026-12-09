/**
 * Checks that each package imports only what its layer allows.
 *
 *   bun scripts/check-boundaries.ts
 *
 * The rules come from architecture.json through the generated module. An
 * unknown package fails the gate. Tests follow the same rules except that a
 * test may import its own package by name.
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, relative, resolve, sep } from "node:path";
import { BOUNDARY_RULES, type BoundaryRule } from "./boundary-rules.generated";

const ROOT = resolve(import.meta.dir, "..");

type Rule = (specifier: string, file: string) => string | null;
type Import = { specifier: string; line: number };

const SUBPATH_ALLOWLIST = new Set([
  "@morse/core/capabilities",
  "@morse/core/compose",
  "@morse/core/context",
  "@morse/core/errors",
  "@morse/core/kernel",
  "@morse/core/model-selection",
  "@morse/core/ontology",
  "@morse/core/ports",
  "@morse/core/prompt",
  "@morse/core/runtime",
  "@morse/core/sandbox",
  "@morse/core/skills",
  "@morse/connect/types",
]);

const IMPORT_PATTERNS = [
  /\bimport\s+(?:type\s+)?(?:[^"'();]*?\s+from\s+)?["']([^"']+)["']/g,
  /\bexport\s+(?:type\s+)?[^"'();]*?\s+from\s+["']([^"']+)["']/g,
  /\bimport\s*\(\s*["']([^"']+)["']\s*\)/g,
];

export function importsOf(source: string): Import[] {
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
    } else if (/\.(ts|tsx)$/.test(entry.name)) {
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

function ruleFor(rule: BoundaryRule, root: string, isTest = false): Rule {
  const base = resolve(root, rule.relativeBase);
  return (specifier, file) => {
    if (specifier.startsWith(".")) return leaves(specifier, file, base);
    for (const name of rule.allow.deepImportDenied) {
      if (!specifier.startsWith(`${name}/`)) continue;
      if (SUBPATH_ALLOWLIST.has(specifier)) continue;
      return `${rule.name} may not deep import "${specifier}", use the package entry`;
    }
    if (
      isTest &&
      (/^(node|bun):/.test(specifier) || specifier.startsWith("@morse/"))
    ) {
      return null;
    }
    for (const name of rule.deny) {
      if (isPackage(specifier, name)) {
        return `${rule.name} may not import "${specifier}"`;
      }
    }
    if (rule.allow.builtins && /^(node|bun):/.test(specifier)) return null;
    if (
      (rule.allow.self || isTest) &&
      (specifier === rule.name || specifier.startsWith(`${rule.name}/`))
    ) {
      return null;
    }
    if (rule.allow.external === "all") return null;
    for (const name of rule.allow.packages) {
      if (isPackage(specifier, name)) return null;
    }
    return `${rule.name} may not import "${specifier}"`;
  };
}

function directoriesIn(directory: string): string[] {
  let entries;
  try {
    entries = readdirSync(directory, { withFileTypes: true });
  } catch {
    return [];
  }
  return entries
    .filter((entry) => entry.isDirectory())
    .map((entry) => resolve(directory, entry.name));
}

function packageDirectories(root: string): string[] {
  const packages = resolve(root, "packages");
  return [
    ...directoriesIn(resolve(root, "apps")),
    ...directoriesIn(packages).filter(
      (directory) => directory !== resolve(packages, "adapters"),
    ),
    ...directoriesIn(resolve(packages, "adapters")),
  ];
}

export function checkBoundaries(root = ROOT): string[] {
  const violations: string[] = [];
  const rules = new Map(BOUNDARY_RULES.map((rule) => [rule.name, rule]));

  for (const dir of packageDirectories(root)) {
    const manifestPath = resolve(dir, "package.json");
    if (!existsSync(manifestPath)) continue;
    let manifest: { name?: string };
    try {
      manifest = JSON.parse(readFileSync(manifestPath, "utf8")) as {
        name?: string;
      };
    } catch {
      violations.push(
        `${relative(root, dir).replace(/\\/g, "/")}: unreadable package.json`,
      );
      continue;
    }
    if (typeof manifest.name !== "string" || manifest.name === "") {
      violations.push(
        `${relative(root, dir).replace(/\\/g, "/")}: missing package name`,
      );
      continue;
    }
    const config = rules.get(manifest.name);
    if (config === undefined) {
      violations.push(
        `${relative(root, dir).replace(/\\/g, "/")}: no boundary rule for "${manifest.name}"`,
      );
      continue;
    }

    const rule = ruleFor(config, root);
    const testRule = ruleFor(config, root, true);
    const src = resolve(root, config.src);
    let files: string[];
    try {
      files = sourceFiles(src);
    } catch {
      violations.push(
        `${relative(root, src).replace(/\\/g, "/")}: missing src`,
      );
      continue;
    }

    for (const file of files) {
      const source = readFileSync(file, "utf8");
      const isTest = /\.test\.(ts|tsx)$/.test(file);
      for (const { specifier, line } of importsOf(source)) {
        const problem = (isTest ? testRule : rule)(specifier, file);
        if (problem) {
          const path = relative(root, file).replace(/\\/g, "/");
          violations.push(`${path}:${line}: ${problem}`);
        }
      }
    }
  }
  return violations;
}

if (import.meta.main) {
  const violations = checkBoundaries();
  if (violations.length > 0) {
    for (const violation of violations) console.error(violation);
    console.error(`\n${violations.length} boundary violation(s).`);
    process.exit(1);
  }
  console.log("boundaries ok");
}
