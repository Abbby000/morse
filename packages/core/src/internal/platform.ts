import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import pkg from "../../package.json" with { type: "json" };
import type { AbsolutePath } from "./types";

export type ShellKind = "git-bash" | "powershell";

const GIT_BASH_CANDIDATES = [
  "C:\\Program Files\\Git\\bin\\bash.exe",
  "C:\\Program Files (x86)\\Git\\bin\\bash.exe",
];

let cachedShell: ShellKind | undefined;

function gitBashPath(): string | undefined {
  return GIT_BASH_CANDIDATES.find((candidate) => existsSync(candidate));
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
    return { file: gitBashPath() ?? "bash.exe", args: ["-c", command] };
  }
  return {
    file: "powershell.exe",
    args: ["-NoProfile", "-NonInteractive", "-Command", command],
  };
}

export function defaultAuthFile(): AbsolutePath {
  return join(homedir(), ".codex", "auth.json") as AbsolutePath;
}

export const CLIENT_VERSION: string = pkg.version;

export const CODEX_BASE_URL = "https://chatgpt.com/backend-api/codex";
