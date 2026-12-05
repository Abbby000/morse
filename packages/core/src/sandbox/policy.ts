import { isAbsolute, relative, resolve } from "node:path";
import type { PathCheck, SandboxPolicy } from "./types";

function contained(root: string, target: string): boolean {
  const path = relative(resolve(root), resolve(target));
  if (path === "") return true;
  if (isAbsolute(path)) return false;
  return path.split(/[\\/]/)[0] !== "..";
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

const NETWORK_COMMAND = /\b(?:curl|wget|fetch|http|https|nc|netcat)\b/i;
const PATH_TOKEN = /(?:^|\s)(?:\.{1,2}[\\/]|[\\/]|[A-Za-z]:[\\/])[^\s]*/g;

export function checkCommand(
  policy: SandboxPolicy,
  cwd: string,
  command: string,
): PathCheck {
  const limits = checkLimits(policy);
  if (!limits.allowed) return limits;
  if (!policy.allowNetwork && NETWORK_COMMAND.test(command)) {
    return { allowed: false, reason: "network access is disabled" };
  }
  if (policy.allowedRoots.length === 0) return { allowed: true };
  const cwdCheck = checkPath(policy, cwd, cwd);
  if (!cwdCheck.allowed) return cwdCheck;
  for (const match of command.matchAll(PATH_TOKEN)) {
    const token = match[0].trim();
    const check = checkPath(policy, cwd, token);
    if (!check.allowed) return check;
  }
  return { allowed: true };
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
