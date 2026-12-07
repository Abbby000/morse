/**
 * Module scaffolder: creates a new module directory in the shape the
 * repo already uses (source file, test file, README, modules.json
 * entry) so agents follow the sanctioned structure instead of
 * inventing one.
 *
 *   bun scripts/new-module.ts packages/core/src/agent/rate-limit
 *   bun scripts/new-module.ts packages/core/src/agent/rate-limit --dry-run
 *   bun scripts/new-module.ts <path> --purpose "Rate-limit tool calls per run"
 *   bun scripts/new-module.ts <path> --rule "Core owns per-run rate limits."
 *
 * The path is the module directory plus the module name as its last
 * segment. Existing files are never overwritten.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { isRecord } from "./baseline";

const SEGMENT = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const MODULE_PATH =
  /^(apps\/[^/]+\/src\/.+|packages\/(?:[^/]+\/src\/.+|adapters\/[^/]+\/src\/.+))$/;

export function isKebabSegment(value: string): boolean {
  return SEGMENT.test(value);
}

export function pascalCase(kebab: string): string {
  return kebab
    .split("-")
    .map((part) =>
      part === "" ? part : part.charAt(0).toUpperCase() + part.slice(1),
    )
    .join("");
}

export function camelCase(kebab: string): string {
  const pascal = pascalCase(kebab);
  return pascal.charAt(0).toLowerCase() + pascal.slice(1);
}

export type ScaffoldOptions = {
  readonly purpose?: string;
  readonly rule?: string;
  readonly includeReadme?: boolean;
};

export function moduleFiles(
  directory: string,
  name: string,
  options: ScaffoldOptions,
): ReadonlyMap<string, string> {
  const pascal = pascalCase(name);
  const purpose =
    options.purpose ?? `Describe what ${name} owns in one sentence.`;
  const source = [
    `/**`,
    ` * ${name} — ${purpose}`,
    ` */`,
    `export type ${pascal}Input = { readonly value: string };`,
    ``,
    `export function ${camelCase(name)}(input: ${pascal}Input): string {`,
    `  return input.value;`,
    `}`,
    ``,
  ].join("\n");
  const test = [
    `import { expect, test } from "bun:test";`,
    `import { ${camelCase(name)} } from "./${name}";`,
    ``,
    `test("${camelCase(name)} returns the input value", () => {`,
    `  expect(${camelCase(name)}({ value: "ok" })).toBe("ok");`,
    `});`,
    ``,
  ].join("\n");
  const readme = [
    `# ${name}`,
    ``,
    purpose,
    ``,
    `## Start here`,
    ``,
    `| File | Owns |`,
    `| --- | --- |`,
    `| \`${name}.ts\` | ${pascal} implementation |`,
    `| \`${name}.test.ts\` | Behavior tests |`,
    ``,
    `## Tests`,
    ``,
    `\`\`\``,
    `bun test ${directory}`,
    `\`\`\``,
    ``,
  ].join("\n");
  const files = new Map([
    [`${directory}/${name}.ts`, source],
    [`${directory}/${name}.test.ts`, test],
  ]);
  if (options.includeReadme !== false) {
    files.set(`${directory}/README.md`, readme);
  }
  return files;
}

/**
 * Add `files` to the manifest entry for `directory`, creating the
 * entry (sorted into place) when the directory is new. Existing
 * entries keep their curated order; new files append.
 */
export function upsertModule(
  manifest: unknown,
  directory: string,
  files: readonly string[],
  rule: string,
): unknown {
  if (!isRecord(manifest)) {
    throw new Error("modules.json is not a JSON object");
  }
  const modules = manifest["modules"];
  if (!Array.isArray(modules)) {
    throw new Error("modules.json has no modules array");
  }
  const entries = [...modules];
  const at = entries.findIndex(
    (entry) => isRecord(entry) && entry["directory"] === directory,
  );
  if (at >= 0) {
    const existing = entries[at];
    if (!isRecord(existing)) {
      throw new Error(`modules.json entry for ${directory} is malformed`);
    }
    const current = Array.isArray(existing["files"])
      ? existing["files"].filter(
          (file): file is string => typeof file === "string",
        )
      : [];
    const merged = [...current];
    for (const file of files) {
      if (!merged.includes(file)) merged.push(file);
    }
    entries[at] = { ...existing, files: merged };
    return { ...manifest, modules: entries };
  }
  const next = [...entries, { directory, files: [...files], rule }];
  next.sort((a, b) => {
    const aDir =
      isRecord(a) && typeof a["directory"] === "string" ? a["directory"] : "";
    const bDir =
      isRecord(b) && typeof b["directory"] === "string" ? b["directory"] : "";
    return aDir.localeCompare(bDir);
  });
  return { ...manifest, modules: next };
}

export type ScaffoldResult = {
  readonly created: readonly string[];
  readonly dryRun: boolean;
};

export function scaffold(
  root: string,
  targetPath: string,
  options: ScaffoldOptions & { readonly dryRun?: boolean },
): ScaffoldResult {
  const normalized = targetPath.replace(/\\/g, "/").replace(/\/$/, "");
  if (!MODULE_PATH.test(normalized)) {
    throw new Error(
      `target must be a module path under a package src/, e.g. packages/core/src/agent/rate-limit; got ${targetPath}`,
    );
  }
  const segments = normalized.split("/");
  const name = segments[segments.length - 1] ?? "";
  const directory = segments.slice(0, -1).join("/");
  if (!isKebabSegment(name)) {
    throw new Error(`module name "${name}" must be lowercase-kebab`);
  }
  for (const segment of directory.split("/")) {
    if (!isKebabSegment(segment) && !segment.startsWith("@")) {
      throw new Error(`path segment "${segment}" must be lowercase-kebab`);
    }
  }
  const manifestPath = join(root, "modules.json");
  const manifest: unknown = JSON.parse(readFileSync(manifestPath, "utf8"));
  const readmeExists = existsSync(join(root, directory, "README.md"));
  const files = moduleFiles(directory, name, {
    ...options,
    includeReadme: !readmeExists,
  });
  const rule =
    options.rule ??
    `Describe what ${directory} owns; replace this sentence when committing.`;
  const updated = upsertModule(manifest, directory, [`${name}.ts`], rule);
  const created = [...files.keys()];
  if (options.dryRun === true) return { created, dryRun: true };
  for (const [relativePath] of files) {
    const absolute = join(root, relativePath);
    if (existsSync(absolute)) {
      throw new Error(`${relativePath} already exists; refusing to overwrite`);
    }
  }
  for (const [relativePath, content] of files) {
    const absolute = join(root, relativePath);
    mkdirSync(dirname(absolute), { recursive: true });
    writeFileSync(absolute, content);
  }
  writeFileSync(manifestPath, `${JSON.stringify(updated, null, 2)}\n`);
  return { created, dryRun: false };
}

function parseOption(
  args: readonly string[],
  flag: string,
): string | undefined {
  const at = args.indexOf(flag);
  return at >= 0 ? args[at + 1] : undefined;
}

if (import.meta.main) {
  const root = resolve(import.meta.dir, "..");
  const args = process.argv.slice(2);
  const target = args.find((arg) => !arg.startsWith("--"));
  if (target === undefined) {
    console.error(
      'usage: bun scripts/new-module.ts <packages/core/src/agent/name> [--dry-run] [--purpose "..."] [--rule "..."]',
    );
    process.exit(1);
  }
  try {
    const result = scaffold(root, target, {
      purpose: parseOption(args, "--purpose"),
      rule: parseOption(args, "--rule"),
      dryRun: args.includes("--dry-run"),
    });
    const verb = result.dryRun ? "would create" : "created";
    for (const path of result.created) console.log(`${verb}: ${path}`);
    console.log("updated: modules.json");
    if (result.dryRun) console.log("(dry run: nothing written)");
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  }
}
