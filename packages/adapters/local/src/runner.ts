import { spawn } from "node:child_process";
import type { ChildProcess } from "node:child_process";
import { checkCommand, MorseError } from "@morse/core";
import type { CommandRunner, SandboxPolicy, ToolResult } from "@morse/core";
import { shellInvocation } from "./platform";

const MAX_OUTPUT_CHARS = 100000;

/**
 * Spawns the platform shell and captures combined output. A sandbox policy
 * adds command grants, a time limit, and an output limit. The default keeps
 * the original unrestricted behavior.
 */
export function spawnCommandRunner(policy?: SandboxPolicy): CommandRunner {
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
      return runCommand(file, args, options, effective);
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

    const maxOutput =
      policy !== undefined && policy.maxOutputBytes > 0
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
      child.kill("SIGTERM");
      setTimeout(() => {
        if (!settled) child.kill("SIGKILL");
      }, 2000).unref();
    };

    const signal = options.signal;
    const onAbort = () => terminate();
    const cleanup = () => {
      signal?.removeEventListener("abort", onAbort);
    };
    signal?.addEventListener("abort", onAbort, { once: true });

    const timeoutMs = policy?.maxCommandMs ?? 0;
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
        policy !== undefined && policy.maxOutputBytes > 0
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
