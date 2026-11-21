import { spawn } from "node:child_process";
import type { ChildProcess } from "node:child_process";
import { MorseError } from "../internal/errors";
import { shellInvocation } from "../internal/platform";
import type { ToolResult } from "../internal/types";
import type { CommandRunner } from "./runner";

const MAX_OUTPUT_CHARS = 100000;

/**
 * The default `CommandRunner`: spawns the platform shell and captures the
 * combined output. This is the `runCommand` the `bash` tool used before the
 * port, moved out of `tools/bash.ts` as-is.
 */
export function spawnCommandRunner(): CommandRunner {
  return {
    run(command, options) {
      const { file, args } = shellInvocation(options.shell, command);
      return runCommand(file, args, options);
    },
  };
}

function runCommand(
  file: string,
  shellArgs: string[],
  options: { cwd: string; signal?: AbortSignal },
): Promise<ToolResult> {
  return new Promise((settle, reject) => {
    let child: ChildProcess;
    try {
      child = spawn(file, shellArgs, {
        cwd: options.cwd,
        windowsHide: true,
        stdio: ["ignore", "pipe", "pipe"],
      });
    } catch (cause) {
      settle({
        ok: false,
        error: `could not start ${file}: ${describe(cause)}`,
      });
      return;
    }

    let output = "";
    let settled = false;
    const collect = (chunk: Buffer) => {
      output += chunk.toString("utf8");
    };
    child.stdout?.on("data", collect);
    child.stderr?.on("data", collect);

    const signal = options.signal;
    const onAbort = () => {
      child.kill();
    };
    const cleanup = () => {
      signal?.removeEventListener("abort", onAbort);
    };
    signal?.addEventListener("abort", onAbort, { once: true });

    child.on("error", (cause) => {
      if (settled) return;
      settled = true;
      cleanup();
      settle({
        ok: false,
        error: `could not start ${file}: ${describe(cause)}`,
      });
    });

    child.on("close", (code, signalName) => {
      if (settled) return;
      settled = true;
      cleanup();
      if (signal?.aborted) {
        reject(new MorseError("cancelled", "bash command aborted"));
        return;
      }
      settle({ ok: true, output: formatOutput(output, code, signalName) });
    });
  });
}

function formatOutput(
  output: string,
  code: number | null,
  signalName: NodeJS.Signals | null,
): string {
  let text = output;
  if (text.length > MAX_OUTPUT_CHARS) {
    text = `${text.slice(0, MAX_OUTPUT_CHARS)}\n[output truncated at ${MAX_OUTPUT_CHARS} characters]`;
  }
  const status =
    code === null
      ? `terminated by signal ${signalName ?? "unknown"}`
      : `exit code: ${code}`;
  return text.length > 0 ? `${text}\n${status}` : status;
}

function describe(cause: unknown): string {
  if (cause instanceof Error) return cause.message;
  return String(cause);
}
