import { lstat, realpath } from "node:fs/promises";
import { dirname, isAbsolute, relative, resolve } from "node:path";
import { checkPath } from "../../sandbox";
import type { SandboxPolicy } from "../../sandbox";

/**
 * A path that is safe to touch: lexically inside the working directory and,
 * after resolving links, still inside it. A rejection is a normal result so a
 * tool can hand it to the model as a correctable error.
 */
export type PathResolution =
  { ok: true; path: string } | { ok: false; error: string };

const CASE_INSENSITIVE = process.platform === "win32";

export async function resolveInside(
  cwd: string,
  requested: string,
  policy?: SandboxPolicy,
): Promise<PathResolution> {
  if (policy !== undefined) {
    const check = checkPath(policy, cwd, requested);
    if (!check.allowed) {
      return {
        ok: false,
        error: check.reason ?? "path is outside the sandbox",
      };
    }
  }
  if (requested.trim() === "") {
    return {
      ok: false,
      error: `path must not be empty. Pass a path inside the working directory ${cwd}.`,
    };
  }
  if (requested.includes("\0")) {
    return { ok: false, error: "path must not contain a NUL byte." };
  }

  const target = isAbsolute(requested) ? requested : resolve(cwd, requested);
  if (!isInside(cwd, target)) return outside(requested, cwd);

  let realCwd: string;
  try {
    realCwd = await realpath(cwd);
  } catch (cause) {
    return {
      ok: false,
      error: `cannot resolve the working directory ${cwd}: ${describe(cause)}`,
    };
  }

  let realTarget: string;
  try {
    realTarget = await realpath(target);
  } catch (cause) {
    if (errorCode(cause) !== "ENOENT")
      return { ok: false, error: `${target}: ${describe(cause)}` };

    // A broken symlink exists but has no real path. Writing through it would
    // create the file wherever the link points, which may be outside cwd.
    const existing = await lstat(target).catch(() => null);
    if (existing !== null) {
      return {
        ok: false,
        error: `${target} is a symlink or junction that does not resolve. Create its target inside ${cwd}, or use the real path.`,
      };
    }

    const parent = dirname(target);
    let realParent: string;
    try {
      realParent = await realpath(parent);
    } catch (parentCause) {
      if (errorCode(parentCause) === "ENOENT") {
        return {
          ok: false,
          error: `cannot create ${target}: its parent directory ${parent} does not exist. Create the parent inside ${cwd} first.`,
        };
      }
      return {
        ok: false,
        error: `${parent}: ${describe(parentCause)}`,
      };
    }

    if (!isInside(realCwd, realParent)) return outside(requested, cwd);
    return { ok: true, path: target };
  }

  if (!isInside(realCwd, realTarget)) return outside(requested, cwd);
  return { ok: true, path: target };
}

/** Whether `child` is `parent` itself or sits below it. */
function isInside(parent: string, child: string): boolean {
  const from = CASE_INSENSITIVE ? parent.toLowerCase() : parent;
  const to = CASE_INSENSITIVE ? child.toLowerCase() : child;
  const rel = relative(from, to);
  if (rel === "") return true;
  if (isAbsolute(rel)) return false;
  return rel.split(/[\\/]/)[0] !== "..";
}

function outside(requested: string, cwd: string): PathResolution {
  return {
    ok: false,
    error: `${requested} is outside the working directory ${cwd}. Use a path inside it, such as a relative path.`,
  };
}

function errorCode(cause: unknown): string | undefined {
  return (cause as NodeJS.ErrnoException | undefined)?.code;
}

function describe(cause: unknown): string {
  if (cause instanceof Error) return cause.message;
  return String(cause);
}
