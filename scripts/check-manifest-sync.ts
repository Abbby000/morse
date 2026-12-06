import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * Manifest-sync gate: every path a manifest lists must still exist in the
 * tree. Removed modules leave stale entries in `modules.json` and
 * `architecture.json`; this check fails when a listed path is gone.
 * Collection is conservative so ordinary manifest strings (package names,
 * rules, prose) are not mistaken for paths.
 */

const MANIFEST_NAMES = ["modules.json", "architecture.json"];

// Keys whose string values are paths by declaration. The real manifests use
// `directory` (modules.json) and `src`/`relativeBase` (architecture.json)
// alongside the generic `path`/`dir`.
const PATH_KEYS = new Set(["path", "dir", "directory", "src", "relativeBase"]);

function looksLikePath(value: string): boolean {
  // Plain array entries count as paths only when they look like one: a
  // slash, no whitespace, and not a scoped package name like "@morse/core".
  return value.includes("/") && !/\s/.test(value) && !value.startsWith("@");
}

export function collectManifestPaths(manifest: unknown): string[] {
  const paths: string[] = [];
  const walk = (value: unknown): void => {
    if (Array.isArray(value)) {
      for (const entry of value) {
        if (typeof entry === "string") {
          if (looksLikePath(entry)) paths.push(entry);
        } else {
          walk(entry);
        }
      }
    } else if (value !== null && typeof value === "object") {
      for (const [key, entry] of Object.entries(value)) {
        if (typeof entry === "string") {
          if (PATH_KEYS.has(key)) paths.push(entry);
        } else {
          walk(entry);
        }
      }
    }
  };
  walk(manifest);
  return paths;
}

export function findMissingManifestPaths(
  paths: readonly string[],
  exists: (path: string) => boolean,
): string[] {
  const violations: string[] = [];
  for (const path of paths) {
    if (!exists(path)) {
      violations.push(`${path}: manifest path does not exist`);
    }
  }
  return violations;
}

if (import.meta.main) {
  const rootDir = process.cwd();
  const paths: string[] = [];
  for (const name of MANIFEST_NAMES) {
    const manifestPath = join(rootDir, name);
    if (!existsSync(manifestPath)) {
      console.error(`missing ${name}; cannot run manifest sync check`);
      process.exit(1);
    }
    const manifest: unknown = JSON.parse(readFileSync(manifestPath, "utf8"));
    paths.push(...collectManifestPaths(manifest));
  }
  const violations = findMissingManifestPaths([...new Set(paths)], (path) =>
    existsSync(join(rootDir, path)),
  );
  if (violations.length > 0) {
    console.error("manifest sync violations:");
    for (const violation of violations) console.error(`- ${violation}`);
    process.exit(1);
  }
  console.log("manifest sync: ok");
}
