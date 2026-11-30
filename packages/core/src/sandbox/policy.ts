import { isAbsolute, relative, resolve } from "node:path";
import type { PathCheck, SandboxPolicy } from "./types";

function contained(root: string, target: string): boolean {
  const path = relative(resolve(root), resolve(target));
  return path === "" || (!path.startsWith("..") && !isAbsolute(path));
}

export function checkPath(
  policy: SandboxPolicy,
  cwd: string,
  path: string,
): PathCheck {
  const target = isAbsolute(path) ? path : resolve(cwd, path);
  if (policy.allowedRoots.length === 0) return { allowed: true };
  if (policy.allowedRoots.some((root) => contained(root, target))) {
    return { allowed: true };
  }
  return { allowed: false, reason: `path outside sandbox: ${path}` };
}

export function checkNetwork(policy: SandboxPolicy): PathCheck {
  return policy.allowNetwork
    ? { allowed: true }
    : { allowed: false, reason: "network access is disabled" };
}

export function checkLimits(policy: SandboxPolicy): PathCheck {
  if (policy.maxCommandMs < 0 || policy.maxOutputBytes < 0) {
    return { allowed: false, reason: "sandbox limits must be non-negative" };
  }
  return { allowed: true };
}
