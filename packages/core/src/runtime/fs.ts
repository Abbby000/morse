import { lstat, realpath } from "node:fs/promises";
import { dirname, isAbsolute, relative, resolve } from "node:path";
import { checkPath } from "../sandbox";
import type { SandboxPolicy } from "../sandbox";

/**
 * Runtime filesystem confinement: the one module that resolves workspace
 * paths for core tools (A-02, A-03). A path is safe to touch when it is
 * lexically inside the root and, after resolving links, still inside it.
 * A rejection is a normal result so a tool can hand it to the model as a
 * correctable error.
 */
export type PathResolution =
  { ok: true; path: string } | { ok: false; error: string };

const CASE_INSENSITIVE = process.platform === "win32";

/** Whether `child` is `parent` itself or sits below it. */
export function isPathInside(parent: string, child: string): boolean {
  const from = CASE_INSENSITIVE ? parent.toLowerCase() : parent;
  const to = CASE_INSENSITIVE ? child.toLowerCase() : child;
  const rel = relative(from, to);
  if (rel === "") return true;
  if (isAbsolute(rel)) return false;
  return rel.split(/[\\/]/)[0] !== "..";
}

/**
 * Lexically resolve `p` against `root`. Returns the resolved absolute path
 * when it stays inside the root, or null when it would escape.
 */
export function resolvePath(root: string, p: string): string | null {
  const resolved = resolve(root, p);
  return isPathInside(resolve(root), resolved) ? resolved : null;
}

export async function resolveInside(
  root: string,
  requested: string,
  policy?: SandboxPolicy,
): Promise<PathResolution> {
  if (policy !== undefined) {
    const check = checkPath(policy, root, requested);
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
      error: `path must not be empty. Pass a path inside the working directory ${root}.`,
    };
  }
  if (requested.includes("\0")) {
    return { ok: false, error: "path must not contain a NUL byte." };
  }

  const target = isAbsolute(requested) ? requested : resolve(root, requested);
  if (!isPathInside(root, target)) return outside(requested, root);

  let realRoot: string;
  try {
    realRoot = await realpath(root);
  } catch (cause) {
    return {
      ok: false,
      error: `cannot resolve the working directory ${root}: ${describe(cause)}`,
    };
  }

  let realTarget: string;
  try {
    realTarget = await realpath(target);
  } catch (cause) {
    if (errorCode(cause) !== "ENOENT")
      return { ok: false, error: `${target}: ${describe(cause)}` };

    // A broken symlink exists but has no real path. Writing through it would
    // create the file wherever the link points, which may be outside root.
    const existing = await lstat(target).catch(() => null);
    if (existing !== null) {
      return {
        ok: false,
        error: `${target} is a symlink or junction that does not resolve. Create its target inside ${root}, or use the real path.`,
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
          error: `cannot create ${target}: its parent directory ${parent} does not exist. Create the parent inside ${root} first.`,
        };
      }
      return { ok: false, error: `${parent}: ${describe(parentCause)}` };
    }

    if (!isPathInside(realRoot, realParent)) return outside(requested, root);
    return { ok: true, path: target };
  }

  if (!isPathInside(realRoot, realTarget)) return outside(requested, root);
  return { ok: true, path: target };
}

function outside(requested: string, root: string): PathResolution {
  return {
    ok: false,
    error: `${requested} is outside the working directory ${root}. Use a path inside it, such as a relative path.`,
  };
}

function errorCode(cause: unknown): string | undefined {
  return (cause as NodeJS.ErrnoException | undefined)?.code;
}

function describe(cause: unknown): string {
  if (cause instanceof Error) return cause.message;
  return String(cause);
}
