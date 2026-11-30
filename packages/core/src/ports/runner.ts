import type { SandboxPolicy } from "../sandbox";
import type { ToolResult } from "../internal/types";

/** The shell a command runner uses for a tool call. */
export type ShellKind = "git-bash" | "powershell";

/** Options for one command run. */
export type CommandRunOptions = {
  /** The shell the command is handed to. */
  shell: ShellKind;
  /** The directory the child process runs in. */
  cwd: string;
  /** Aborting kills the child; the run rejects with a cancelled result. */
  signal?: AbortSignal;
  /** Optional sandbox enforcement for this process. */
  policy?: SandboxPolicy;
};

/**
 * Runs one shell command and reports its combined stdout and stderr followed
 * by the exit status. A host without a terminal can return a tool failure.
 */
export interface CommandRunner {
  run(command: string, options: CommandRunOptions): Promise<ToolResult>;
}
