/**
 * Shared file listing for the static gates: source files under given
 * repo directories, and the git-tracked file set. Paths are
 * repo-relative with forward slashes on every platform.
 */
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";
import { join, resolve, sep } from "node:path";

const IGNORED_DIRS = new Set(["node_modules", "dist", ".git", ".agents"]);
const SOURCE_FILE = /\.(ts|tsx)$/;

function toRepoPath(root: string, absolute: string): string {
  return absolute.slice(root.length + 1).split(sep).join("/");
}

/** All TypeScript source files under `dirs`, repo-relative and sorted. */
export function listSourceFiles(
  root: string,
  dirs: readonly string[],
): string[] {
  const files: string[] = [];
  const walk = (directory: string): void => {
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      if (IGNORED_DIRS.has(entry.name)) continue;
      const path = join(directory, entry.name);
      if (entry.isDirectory()) walk(path);
      else if (SOURCE_FILE.test(entry.name)) {
        files.push(toRepoPath(root, path));
      }
    }
  };
  for (const dir of dirs) {
    const absolute = resolve(root, dir);
    if (existsSync(absolute)) walk(absolute);
  }
  return files.sort();
}

/** Every path `git ls-files` reports, as a set of repo-relative paths. */
export function gitTrackedFiles(root: string): Set<string> {
  const text = execFileSync("git", ["ls-files"], {
    cwd: root,
    encoding: "utf8",
  });
  return new Set(
    text
      .split("\n")
      .map((line) => line.trim())
      .filter((line) => line !== ""),
  );
}
