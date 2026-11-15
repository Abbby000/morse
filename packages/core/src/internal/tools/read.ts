import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { z } from "zod";
import type { Tool } from "../types";

const ReadArgsSchema = z.strictObject({
  path: z.string().min(1),
  offset: z.number().int().min(1).optional(),
  limit: z.number().int().min(1).optional(),
});

type ReadArgs = z.infer<typeof ReadArgsSchema>;

const DEFAULT_LIMIT = 2000;
const BINARY_PROBE_BYTES = 8192;
const UTF8_BOM = "\uFEFF";

export const readTool: Tool<ReadArgs> = {
  name: "read",
  description:
    "Read a text file and return it with line numbers, one line per row, formatted as `   12| the line text`. The line number is the stable anchor for edit. Relative paths resolve against the working directory. Binary files are refused instead of dumped as bytes. Use offset and limit to page through a large file.",
  schema: ReadArgsSchema,
  async execute(args, ctx) {
    const target = resolve(ctx.cwd, args.path);

    let bytes: Buffer;
    try {
      bytes = await readFile(target);
    } catch (cause) {
      return { ok: false, error: describeFsError(cause, target) };
    }

    if (bytes.subarray(0, BINARY_PROBE_BYTES).includes(0)) {
      return {
        ok: false,
        error: `${target} looks binary: a NUL byte appears in the first ${BINARY_PROBE_BYTES} bytes. This tool only reads text.`,
      };
    }

    let text = bytes.toString("utf8");
    if (text.startsWith(UTF8_BOM)) text = text.slice(UTF8_BOM.length);

    const lines = splitLines(text);
    if (lines.length === 0) return { ok: true, output: `${target} is empty.` };

    const start = Math.min((args.offset ?? 1) - 1, lines.length);
    const limit = args.limit ?? DEFAULT_LIMIT;
    const slice = lines.slice(start, start + limit);

    if (slice.length === 0) {
      return {
        ok: true,
        output: `offset ${args.offset} is past the end of ${target}, which has ${lines.length} lines.`,
      };
    }

    const body = slice
      .map(
        (line, index) =>
          `${String(start + index + 1).padStart(5, " ")}| ${line}`,
      )
      .join("\n");

    if (slice.length === lines.length && start === 0)
      return { ok: true, output: body };

    const first = start + 1;
    const last = start + slice.length;
    return {
      ok: true,
      output: `${body}\n[showing lines ${first}-${last} of ${lines.length}]`,
    };
  },
};

/** Splits on LF only, so a CRLF file keeps its CR on every line and stays verbatim. */
function splitLines(text: string): string[] {
  if (text === "") return [];
  const parts = text.split("\n");
  if (parts[parts.length - 1] === "") parts.pop();
  return parts;
}

function describeFsError(cause: unknown, target: string): string {
  const code = (cause as NodeJS.ErrnoException | undefined)?.code;
  if (code === "ENOENT") return `no such file: ${target}`;
  if (code === "EACCES" || code === "EPERM")
    return `permission denied: ${target}`;
  if (code === "EISDIR") return `path is a directory, not a file: ${target}`;
  if (cause instanceof Error) return `${target}: ${cause.message}`;
  return `${target}: ${String(cause)}`;
}
