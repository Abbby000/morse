import { z } from "zod";
import type { Tool, ToolContext } from "../types";
import { resolveInside } from "./paths";
import {
  BINARY_PROBE_BYTES,
  describeFsError,
  detectEol,
  looksBinary,
  restoreText,
  stripBom,
} from "./textfile";

const WriteArgsSchema = z.strictObject({
  files: z
    .array(
      z.strictObject({
        path: z.string().min(1),
        content: z.string(),
      }),
    )
    .min(1),
});

type WriteArgs = z.infer<typeof WriteArgsSchema>;

export const writeTool: Tool<WriteArgs> = {
  name: "write",
  description:
    "Write whole text files. Use it to create a file or to replace one whose content changes too much for edit. An existing file keeps its line endings (CRLF or LF) and byte-order mark; a new file uses LF. A binary file is refused. Relative paths resolve against the working directory.",
  schema: WriteArgsSchema,
  async execute(args, ctx) {
    const written: string[] = [];

    for (let index = 0; index < args.files.length; index += 1) {
      const file = args.files[index]!;
      const resolved = await resolveInside(ctx.cwd, file.path, ctx.sandbox);
      if (!resolved.ok) return { ok: false, error: resolved.error };
      const target = resolved.path;
      const style = await existingStyle(ctx, target);
      if ("error" in style) return style;

      try {
        await ctx.fs.writeFile(
          target,
          restoreText(
            file.content.replace(/\r\n/g, "\n"),
            style.eol,
            style.hadBom,
          ),
        );
      } catch (cause) {
        return { ok: false, error: describeFsError(cause, target) };
      }
      written.push(file.path);
    }

    const fileWord = written.length === 1 ? "file" : "files";
    return {
      ok: true,
      output: `wrote ${written.length} ${fileWord}: ${written.join(", ")}`,
    };
  },
};

/** Reads the line endings and byte-order mark to preserve, or a missing file's defaults. */
async function existingStyle(
  ctx: ToolContext,
  target: string,
): Promise<
  { eol: "\r\n" | "\n"; hadBom: boolean } | { ok: false; error: string }
> {
  let bytes: Buffer;
  try {
    bytes = await ctx.fs.readFile(target);
  } catch (cause) {
    const code = (cause as NodeJS.ErrnoException | undefined)?.code;
    if (code === "ENOENT") return { eol: "\n", hadBom: false };
    return { ok: false, error: describeFsError(cause, target) };
  }

  if (looksBinary(bytes)) {
    return {
      ok: false,
      error: `${target} looks binary: a NUL byte appears in the first ${BINARY_PROBE_BYTES} bytes. This tool only writes text.`,
    };
  }

  const stripped = stripBom(bytes.toString("utf8"));
  return { eol: detectEol(stripped.text), hadBom: stripped.hadBom };
}
