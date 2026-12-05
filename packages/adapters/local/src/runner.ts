import { spawn } from "node:child_process";
import type { ChildProcess } from "node:child_process";
import { checkCommand, MorseError } from "@morse/core";
import type { CommandRunner, SandboxPolicy, ToolResult } from "@morse/core";
import { shellInvocation } from "./platform";

const MAX_OUTPUT_CHARS = 100000;

/** Commands are stopped after this long unless a policy or limit says otherwise. */
export const DEFAULT_COMMAND_TIMEOUT_MS = 300_000;

export type CommandRunnerLimits = {
  /** Per-run timeout override in ms; 0 means no timeout. A sandbox policy limit still wins. */
  timeoutMs?: number;
  /** Output cap in bytes for every run from this runner. */
  maxOutputBytes?: number;
};

/**
 * Spawns the platform shell and captures combined output. A sandbox policy
 * adds command grants, a time limit, and an output limit. Either way a run
 * is bounded: a timeout (by default five minutes) and an output cap always
 * apply, and stopping a run kills the whole process tree.
 */
export function spawnCommandRunner(
  policy?: SandboxPolicy,
  limits?: CommandRunnerLimits,
): CommandRunner {
  return {
    run(command, options) {
      const effective = options.policy ?? policy;
      if (effective !== undefined) {
        const check = checkCommand(effective, options.cwd, command);
        if (!check.allowed) {
          return Promise.resolve({
            ok: false,
            error: check.reason ?? "command is outside the sandbox",
          });
        }
      }
      const { file, args } = shellInvocation(options.shell, command);
      return runCommand(file, args, options, effective, limits);
    },
  };
}

function runCommand(
  file: string,
  shellArgs: string[],
  options: {
    cwd: string;
    signal?: AbortSignal;
  },
  policy?: SandboxPolicy,
  limits?: CommandRunnerLimits,
): Promise<ToolResult> {
  return new Promise((settle, reject) => {
    let child: ChildProcess;
    try {
      child = spawn(file, shellArgs, {
        cwd: options.cwd,
        windowsHide: true,
        detached: process.platform !== "win32",
        stdio: ["ignore", "pipe", "pipe"],
      });
    } catch (cause) {
      settle({
        ok: false,
        error: `could not start ${file}: ${describe(cause)}`,
      });
      return;
    }

    const maxOutput =
      limits?.maxOutputBytes !== undefined
        ? limits.maxOutputBytes
        : policy !== undefined && policy.maxOutputBytes > 0
          ? policy.maxOutputBytes
          : MAX_OUTPUT_CHARS;
    const chunks: Buffer[] = [];
    let bytes = 0;
    let truncated = false;
    let settled = false;
    const collect = (chunk: Buffer) => {
      if (bytes + chunk.length > maxOutput) {
        truncated = true;
        return;
      }
      chunks.push(chunk);
      bytes += chunk.length;
    };
    child.stdout?.on("data", collect);
    child.stderr?.on("data", collect);

    const terminate = (): void => {
      if (process.platform === "win32" && child.pid !== undefined) {
        const killer = spawn(
          "taskkill",
          ["/pid", String(child.pid), "/t", "/f"],
          {
            stdio: "ignore",
            windowsHide: true,
          },
        );
        killer.on("error", () => undefined);
        return;
      }
      const killGroup = (signal: NodeJS.Signals): void => {
        if (child.pid !== undefined) {
          try {
            process.kill(-child.pid, signal);
            return;
          } catch {
            // The group is gone or unsupported; fall through to the child.
          }
        }
        child.kill(signal);
      };
      killGroup("SIGTERM");
      setTimeout(() => {
        if (child.exitCode === null && child.signalCode === null) {
          killGroup("SIGKILL");
        }
      }, 2000).unref();
    };

    const signal = options.signal;
    const onAbort = () => terminate();
    const cleanup = () => {
      signal?.removeEventListener("abort", onAbort);
    };
    signal?.addEventListener("abort", onAbort, { once: true });

    const timeoutMs =
      policy !== undefined && policy.maxCommandMs > 0
        ? policy.maxCommandMs
        : (limits?.timeoutMs ?? DEFAULT_COMMAND_TIMEOUT_MS);
    let timer: ReturnType<typeof setTimeout> | null = null;
    if (timeoutMs > 0) {
      timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        cleanup();
        terminate();
        settle({
          ok: false,
          error: `command timed out after ${timeoutMs} ms`,
        });
      }, timeoutMs);
      timer.unref();
    }

    child.on("error", (cause) => {
      if (settled) return;
      settled = true;
      cleanup();
      if (timer !== null) clearTimeout(timer);
      settle({
        ok: false,
        error: `could not start ${file}: ${describe(cause)}`,
      });
    });

    child.on("close", (code, signalName) => {
      if (settled) return;
      settled = true;
      cleanup();
      if (timer !== null) clearTimeout(timer);
      if (signal?.aborted) {
        reject(new MorseError("cancelled", "bash command aborted"));
        return;
      }
      const output = Buffer.concat(chunks).toString("utf8");
      const limitLabel =
        limits?.maxOutputBytes !== undefined ||
        (policy !== undefined && policy.maxOutputBytes > 0)
          ? `${maxOutput} bytes`
          : `${MAX_OUTPUT_CHARS} characters`;
      settle({
        ok: true,
        output: formatOutput(output, truncated, limitLabel, code, signalName),
      });
    });
  });
}

function formatOutput(
  output: string,
  truncated: boolean,
  limitLabel: string,
  code: number | null,
  signalName: NodeJS.Signals | null,
): string {
  let text = output;
  if (truncated) {
    text = `${text}\n[output truncated at ${limitLabel}]`;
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
