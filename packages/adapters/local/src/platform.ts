import { existsSync } from "node:fs";
import type { ShellKind } from "@morse/core";

const GIT_BASH_CANDIDATES = [
  "C:\\Program Files\\Git\\bin\\bash.exe",
  "C:\\Program Files (x86)\\Git\\bin\\bash.exe",
];

let cachedShell: ShellKind | undefined;

function gitBashPath(): string | undefined {
  return GIT_BASH_CANDIDATES.find((candidate) => existsSync(candidate));
}

export function posixShellPath(): string {
  const shell = process.env["SHELL"]?.trim();
  if (shell !== undefined && shell !== "" && !/\s/.test(shell)) return shell;
  return existsSync("/bin/bash") ? "/bin/bash" : "/bin/sh";
}

function defaultPosixShell(): string {
  return posixShellPath();
}

export function resolveShell(): ShellKind {
  if (cachedShell) return cachedShell;
  if (process.platform !== "win32") {
    cachedShell = "git-bash";
    return cachedShell;
  }
  cachedShell = gitBashPath() ? "git-bash" : "powershell";
  return cachedShell;
}

export function shellInvocation(
  shell: ShellKind,
  command: string,
): { file: string; args: string[] } {
  if (shell === "git-bash") {
    if (process.platform === "win32") {
      return { file: gitBashPath() ?? "bash", args: ["-c", command] };
    }
    return { file: defaultPosixShell(), args: ["-c", command] };
  }
  return {
    file: "powershell.exe",
    args: ["-NoProfile", "-NonInteractive", "-Command", command],
  };
}

export function _resetShellCacheForTests(): void {
  cachedShell = undefined;
}
