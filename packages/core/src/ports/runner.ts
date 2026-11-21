import type { ShellKind } from "../internal/platform";
import type { ToolResult } from "../internal/types";

/** Options for one command run. */
export type CommandRunOptions = {
  /** The platform shell the command is handed to. */
  shell: ShellKind;
  /** The directory the child process runs in. */
  cwd: string;
  /** Aborting kills the child; the run rejects with a cancelled result. */
  signal?: AbortSignal;
};

/**
 * Runs one shell command and reports its combined stdout and stderr
 * followed by the exit status. Today's default is `spawnCommandRunner()`.
 */
export interface CommandRunner {
  run(command: string, options: CommandRunOptions): Promise<ToolResult>;
}
