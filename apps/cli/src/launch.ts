import type { Options } from "./args";

export type Launch =
  | { readonly useTui: false }
  | { readonly useTui: true; readonly initialPrompt?: string };

/**
 * Decides between the TUI and the classic one-shot path.
 * A task typed on a terminal opens the TUI and runs once inside it.
 * One-shot output formats and prompt files stay on the classic path.
 */
export function launchDecision(
  options: Pick<Options, "classic" | "task" | "promptFile" | "outputFormat">,
  tty: { readonly stdin: boolean; readonly stdout: boolean },
): Launch {
  if (options.classic || !tty.stdin || !tty.stdout) return { useTui: false };
  if (options.outputFormat !== undefined) return { useTui: false };
  if (options.promptFile !== undefined) return { useTui: false };
  if (options.task === "") return { useTui: true };
  return { useTui: true, initialPrompt: options.task };
}
