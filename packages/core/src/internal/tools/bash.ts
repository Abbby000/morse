import { spawn } from "node:child_process";
import type { ChildProcess } from "node:child_process";
import { z } from "zod";
import { MorseError } from "../errors";
import { needsApproval } from "../approval";
import { shellInvocation } from "../platform";
import type { Tool, ToolContext, ToolResult } from "../types";

const BashArgsSchema = z.strictObject({
  command: z.string().min(1),
});

type BashArgs = z.infer<typeof BashArgsSchema>;

const MAX_OUTPUT_CHARS = 100000;

export const bashTool: Tool<BashArgs> = {
  name: "bash",
  description:
    "Run one shell command in the platform shell (Git Bash or PowerShell) and return its combined stdout and stderr followed by the exit code. The command is handed to the shell as a single argument, so nothing in it is reinterpreted as a flag. An aborted run kills the child process.",
  schema: BashArgsSchema,
  async execute(args, ctx) {
    if (needsApproval(args.command)) {
      const allowed = await ctx.approve({
        command: args.command,
        cwd: ctx.cwd,
      });
      if (!allowed) {
        return {
          ok: false,
          error:
            "the user denied permission to run this command. Do not retry it. Ask the user, or choose an approach that does not need it.",
        };
      }
    }
    const { file, args: shellArgs } = shellInvocation(ctx.shell, args.command);
    return await runCommand(file, shellArgs, ctx);
  },
};

function runCommand(
  file: string,
  shellArgs: string[],
  ctx: ToolContext,
): Promise<ToolResult> {
  return new Promise((settle, reject) => {
    let child: ChildProcess;
    try {
      child = spawn(file, shellArgs, {
        cwd: ctx.cwd,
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

    const onAbort = () => {
      child.kill();
    };
    const cleanup = () => {
      ctx.signal.removeEventListener("abort", onAbort);
    };
    ctx.signal.addEventListener("abort", onAbort, { once: true });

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
      if (ctx.signal.aborted) {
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
