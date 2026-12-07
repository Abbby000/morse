/**
 * Shared changed-file listing for the diff-aware gates
 * (check-diff-size, check-test-accompaniment). The base ref resolves
 * from `--base`, then $MORSE_DIFF_BASE (CI sets it to the PR base or
 * push-before SHA), then the merge-base with origin/main, then HEAD.
 * Untracked files count as additions. Paths with spaces or non-ASCII
 * bytes are quoted by git and will not round-trip; this repo's paths
 * are lowercase kebab by hygiene rule.
 */
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

export type ChangeStatus = "added" | "modified" | "deleted" | "renamed";

export type ChangedFile = {
  readonly path: string;
  readonly added: number;
  readonly deleted: number;
  readonly status: ChangeStatus;
};

function git(root: string, args: readonly string[]): string {
  return execFileSync(
    "git",
    ["-c", "core.autocrlf=false", "-c", "core.safecrlf=false", ...args],
    { cwd: root, encoding: "utf8" },
  );
}

type LineCounts = { readonly added: number; readonly deleted: number };

export function parseNumstat(
  text: string,
): ReadonlyMap<string, LineCounts> {
  const map = new Map<string, LineCounts>();
  for (const line of text.split("\n")) {
    if (line === "") continue;
    const parts = line.split("\t");
    if (parts.length < 3) continue;
    const rawPath = parts.slice(2).join("\t");
    const arrow = rawPath.lastIndexOf(" => ");
    const path = arrow >= 0 ? rawPath.slice(arrow + 4) : rawPath;
    const parseCount = (value: string | undefined): number => {
      if (value === undefined || value === "-") return 0;
      const count = Number(value);
      return Number.isFinite(count) ? count : 0;
    };
    map.set(path, {
      added: parseCount(parts[0]),
      deleted: parseCount(parts[1]),
    });
  }
  return map;
}

const STATUS_BY_CODE: Readonly<Record<string, ChangeStatus>> = {
  A: "added",
  M: "modified",
  D: "deleted",
  R: "renamed",
  C: "added",
  T: "modified",
  U: "modified",
};

export function parseNameStatus(
  text: string,
): ReadonlyMap<string, ChangeStatus> {
  const map = new Map<string, ChangeStatus>();
  for (const line of text.split("\n")) {
    if (line === "") continue;
    const parts = line.split("\t");
    const code = parts[0] ?? "";
    const status = STATUS_BY_CODE[code.charAt(0)];
    if (status === undefined) continue;
    const path = parts[parts.length - 1] ?? "";
    if (path !== "") map.set(path, status);
  }
  return map;
}

/** Generated and lockfile churn never counts toward diff budgets. */
export function isGeneratedPath(path: string): boolean {
  return (
    path === "bun.lock" ||
    path.startsWith("docs/generated/") ||
    path.includes(".generated.")
  );
}

export function countLines(bytes: Uint8Array): number {
  if (bytes.length === 0) return 0;
  let lines = 0;
  for (const byte of bytes) {
    if (byte === 10) lines++;
  }
  return bytes[bytes.length - 1] === 10 ? lines : lines + 1;
}

function refExists(root: string, ref: string): boolean {
  try {
    execFileSync("git", ["rev-parse", "--verify", "--quiet", `${ref}^{commit}`], {
      cwd: root,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    });
    return true;
  } catch {
    return false;
  }
}

export function resolveBase(
  root: string,
  explicit: string | undefined,
): string {
  const fromEnv = process.env["MORSE_DIFF_BASE"];
  const candidates = [explicit, fromEnv];
  for (const candidate of candidates) {
    if (candidate === undefined || candidate === "") continue;
    if (/^0+$/.test(candidate)) continue;
    if (refExists(root, candidate)) return candidate;
  }
  if (refExists(root, "origin/main")) {
    try {
      const merged = git(root, ["merge-base", "HEAD", "origin/main"]).trim();
      if (merged !== "") return merged;
    } catch {
      // fall through to HEAD
    }
  }
  return "HEAD";
}

function untrackedFiles(root: string): readonly string[] {
  const text = git(root, ["ls-files", "--others", "--exclude-standard"]);
  return text
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line !== "");
}

export function changedFiles(
  root: string,
  base: string,
): readonly ChangedFile[] {
  const statuses = parseNameStatus(git(root, ["diff", "--name-status", base]));
  const counts = parseNumstat(git(root, ["diff", "--numstat", base]));
  const files: ChangedFile[] = [];
  for (const [path, status] of statuses) {
    const lineCounts = counts.get(path) ?? { added: 0, deleted: 0 };
    files.push({
      path,
      added: lineCounts.added,
      deleted: lineCounts.deleted,
      status,
    });
  }
  for (const path of untrackedFiles(root)) {
    const absolute = join(root, path);
    if (!existsSync(absolute)) continue;
    let lines = 0;
    try {
      const bytes = readFileSync(absolute);
      const head = bytes.subarray(0, Math.min(bytes.length, 8192));
      lines = head.includes(0) ? 0 : countLines(bytes);
    } catch {
      lines = 0;
    }
    files.push({ path, added: lines, deleted: 0, status: "added" });
  }
  return files.sort((a, b) => a.path.localeCompare(b.path));
}
