/**
 * Public-surface snapshot gate: package exports maps, CLI long
 * flags, and server routes, recorded in `scripts/api-snapshot.json`.
 *
 *   bun scripts/check-api-snapshot.ts            check
 *   bun scripts/check-api-snapshot.ts --write    record current surface
 *
 * Surfaces are extracted statically: exports and bin from every
 * workspace package.json, `--long-flag` tokens from the CLI argument
 * parser, and literal plus templated routes from the server router
 * (methods are associated with a path template by proximity to its
 * `.exec(` call). A changed surface shows up as a snapshot diff in
 * the PR, which is the review moment for an intentional break.
 */
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { isRecord } from "./baseline";

export const SNAPSHOT_RELATIVE = join("scripts", "api-snapshot.json");

export type ApiSnapshot = {
  readonly exports: Readonly<Record<string, unknown>>;
  readonly cliFlags: readonly string[];
  readonly serverRoutes: readonly string[];
};

export function extractCliFlags(source: string): readonly string[] {
  const flags = new Set<string>();
  for (const match of source.matchAll(/"(--[a-z][a-z-]*)"/g)) {
    const flag = match[1];
    if (flag !== undefined) flags.add(flag);
  }
  return [...flags].sort();
}

function matchingGroupEnd(body: string, start: number): number {
  let depth = 0;
  let inClass = false;
  for (let index = start; index < body.length; index++) {
    const ch = body[index] ?? "";
    if (ch === "\\") {
      index++;
      continue;
    }
    if (ch === "[") inClass = true;
    else if (ch === "]") inClass = false;
    else if (!inClass && ch === "(") depth++;
    else if (!inClass && ch === ")") {
      depth--;
      if (depth === 0) return index;
    }
  }
  return -1;
}

function scanTemplate(body: string): string {
  let out = "";
  let index = 0;
  while (index < body.length) {
    const ch = body[index] ?? "";
    if (ch === "\\" && index + 1 < body.length) {
      out += body[index + 1] ?? "";
      index += 2;
      continue;
    }
    if (ch === "(") {
      const end = matchingGroupEnd(body, index);
      if (end < 0) break;
      const inner = body.slice(index + 1, end);
      out += inner.startsWith("?:") ? scanTemplate(inner.slice(2)) : ":param";
      index = end + 1;
      if (body[index] === "?") index++;
      continue;
    }
    out += ch;
    index++;
  }
  return out;
}

/** Path templates for one regex body, including the no-optional-segment variant. */
function templateVariants(regexBody: string): readonly string[] {
  const body = regexBody.replace(/^\^/, "").replace(/\$$/, "");
  const variants = new Set([scanTemplate(body)]);
  const optionalAt = body.indexOf("(?:");
  if (optionalAt >= 0) variants.add(scanTemplate(body.slice(0, optionalAt)));
  return [...variants];
}

const METHOD_PATTERN = /request\.method === "(GET|POST|PUT|PATCH|DELETE)"/g;

export function extractServerRoutes(source: string): readonly string[] {
  const routes = new Set<string>();
  const literal =
    /request\.method === "(GET|POST|PUT|PATCH|DELETE)" && path === "([^"]+)"/g;
  for (const match of source.matchAll(literal)) {
    routes.add(`${match[1] ?? ""} ${match[2] ?? ""}`.trim());
  }
  const pathConst = /const\s+(\w+_PATH)\s*=\s*\/([\s\S]*?)\/[a-z]*;/g;
  const templates = [...source.matchAll(pathConst)].map((match) => ({
    variable: match[1] ?? "",
    variants: templateVariants(match[2] ?? ""),
  }));
  const execPositions = templates
    .map((entry) => source.indexOf(`${entry.variable}.exec(`))
    .filter((at) => at >= 0)
    .sort((a, b) => a - b);
  for (const entry of templates) {
    const execAt = source.indexOf(`${entry.variable}.exec(`);
    if (execAt < 0) continue;
    let windowEnd = execAt + 1800;
    for (const position of execPositions) {
      if (position > execAt) {
        windowEnd = Math.min(windowEnd, position);
        break;
      }
    }
    const literalAt = source.indexOf('path === "', execAt);
    if (literalAt >= 0) windowEnd = Math.min(windowEnd, literalAt);
    const window = source.slice(execAt, windowEnd);
    const methods = new Set<string>();
    for (const method of window.matchAll(METHOD_PATTERN)) {
      const name = method[1];
      if (name !== undefined) methods.add(name);
    }
    for (const template of entry.variants) {
      for (const method of methods) routes.add(`${method} ${template}`);
      if (methods.size === 0) routes.add(template);
    }
  }
  return [...routes].sort();
}

function stableStringify(value: unknown): string {
  if (Array.isArray(value)) {
    return `[${value.map((entry) => stableStringify(entry)).join(",")}]`;
  }
  if (isRecord(value)) {
    const parts = Object.keys(value)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${stableStringify(value[key])}`);
    return `{${parts.join(",")}}`;
  }
  return value === undefined ? "null" : JSON.stringify(value);
}

export function snapshotDiff(
  expected: unknown,
  actual: unknown,
): readonly string[] {
  const diffs: string[] = [];
  const walk = (before: unknown, now: unknown, path: string): void => {
    if (isRecord(before) && isRecord(now)) {
      const keys = new Set([...Object.keys(before), ...Object.keys(now)]);
      for (const key of [...keys].sort()) {
        walk(before[key], now[key], path === "" ? key : `${path}.${key}`);
      }
      return;
    }
    if (stableStringify(before) !== stableStringify(now)) {
      diffs.push(
        `${path}: ${stableStringify(before)} -> ${stableStringify(now)}`,
      );
    }
  };
  walk(expected, actual, "");
  return diffs;
}

function workspacePackageJsons(root: string): readonly string[] {
  const paths: string[] = [];
  const collect = (parent: string): void => {
    const absolute = join(root, parent);
    if (!existsSync(absolute)) return;
    for (const entry of listEntries(absolute)) {
      paths.push(join(parent, entry, "package.json"));
    }
  };
  collect("apps");
  collect("packages");
  collect(join("packages", "adapters"));
  return paths.sort();
}

function listEntries(directory: string): readonly string[] {
  return readdirSync(directory, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name);
}

function readJsonRecord(path: string): Record<string, unknown> {
  const parsed: unknown = JSON.parse(readFileSync(path, "utf8"));
  if (!isRecord(parsed)) {
    throw new Error(`${path} is not a JSON object`);
  }
  return parsed;
}

export function buildSnapshot(root: string): ApiSnapshot {
  const exportsMap: Record<string, unknown> = {};
  for (const relativePath of workspacePackageJsons(root)) {
    const absolute = join(root, relativePath);
    if (!existsSync(absolute)) continue;
    const manifest = readJsonRecord(absolute);
    const name = manifest["name"];
    if (typeof name !== "string") continue;
    const entry: Record<string, unknown> = {};
    if ("exports" in manifest) entry["exports"] = manifest["exports"];
    if ("bin" in manifest) entry["bin"] = manifest["bin"];
    exportsMap[name] = entry;
  }
  const argsPath = join(root, "apps", "cli", "src", "args.ts");
  const routerPath = join(root, "apps", "server", "src", "router.ts");
  return {
    exports: exportsMap,
    cliFlags: existsSync(argsPath)
      ? extractCliFlags(readFileSync(argsPath, "utf8"))
      : [],
    serverRoutes: existsSync(routerPath)
      ? extractServerRoutes(readFileSync(routerPath, "utf8"))
      : [],
  };
}

export function serializeSnapshot(snapshot: ApiSnapshot): string {
  return `${stableStringify(snapshot)}\n`;
}

if (import.meta.main) {
  const root = resolve(import.meta.dir, "..");
  const snapshotPath = join(root, SNAPSHOT_RELATIVE);
  const current = buildSnapshot(root);
  if (process.argv.includes("--write")) {
    writeFileSync(snapshotPath, serializeSnapshot(current));
    console.log(
      `wrote ${SNAPSHOT_RELATIVE}: ${Object.keys(current.exports).length} package(s), ${current.cliFlags.length} CLI flag(s), ${current.serverRoutes.length} route(s)`,
    );
    process.exit(0);
  }
  if (!existsSync(snapshotPath)) {
    console.error(
      `missing ${SNAPSHOT_RELATIVE}; run: bun scripts/check-api-snapshot.ts --write`,
    );
    process.exit(1);
  }
  const recorded: unknown = JSON.parse(readFileSync(snapshotPath, "utf8"));
  const diffs = snapshotDiff(recorded, current);
  if (diffs.length > 0) {
    console.error("public surface changed:");
    for (const diff of diffs.slice(0, 40)) console.error(`- ${diff}`);
    if (diffs.length > 40) console.error(`- ...and ${diffs.length - 40} more`);
    console.error(
      "\nIf the change is intentional, record it with: bun scripts/check-api-snapshot.ts --write",
    );
    process.exit(1);
  }
  console.log(
    `api ok (${Object.keys(current.exports).length} package(s), ${current.cliFlags.length} CLI flag(s), ${current.serverRoutes.length} route(s))`,
  );
}
