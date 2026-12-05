import { z } from "zod";
import { needsApproval } from "../agent/approval";
import type { Tool, ToolContext } from "../agent/types";

const BashArgsSchema = z.strictObject({
  command: z.string().min(1),
});

type BashArgs = z.infer<typeof BashArgsSchema>;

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
    return ctx.runner.run(args.command, {
      shell: ctx.shell,
      cwd: ctx.cwd,
      signal: ctx.signal,
      policy: ctx.sandbox,
    });
  },
};
