import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { z } from "zod";
import type { Tool } from "../types";

const EditArgsSchema = z.strictObject({
  path: z.string().min(1),
  oldString: z.string(),
  newString: z.string(),
  replaceAll: z.boolean().optional(),
});

type EditArgs = z.infer<typeof EditArgsSchema>;

const BINARY_PROBE_BYTES = 8192;
const UTF8_BOM = "\uFEFF";

export const editTool: Tool<EditArgs> = {
  name: "edit",
  description:
    "Replace an exact string inside a text file. The file's line endings (CRLF or LF) and byte-order mark are detected once and restored on write. oldString must match the file byte for byte and appear exactly once, unless replaceAll is true. Relative paths resolve against the working directory.",
  schema: EditArgsSchema,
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
        error: `${target} looks binary: a NUL byte appears in the first ${BINARY_PROBE_BYTES} bytes. This tool only edits text.`,
      };
    }

    const raw = bytes.toString("utf8");
    const hasBom = raw.startsWith(UTF8_BOM);
    const body = hasBom ? raw.slice(UTF8_BOM.length) : raw;

    let oldText = args.oldString.replace(/\r\n/g, "\n");
    if (oldText.startsWith(UTF8_BOM)) oldText = oldText.slice(UTF8_BOM.length);
    if (oldText === "") {
      return {
        ok: false,
        error:
          "oldString must not be empty. Copy the exact text to replace, including its indentation.",
      };
    }

    const eol = detectEol(body);
    const normalized = body.replace(/\r\n/g, "\n");
    const matches = countOccurrences(normalized, oldText);

    if (matches === 0) {
      return {
        ok: false,
        error: `oldString was not found in ${target}. Read the file again and copy the exact text, including indentation and line endings.`,
      };
    }

    if (matches > 1 && args.replaceAll !== true) {
      return {
        ok: false,
        error: `oldString matched ${matches} times in ${target}. Include more surrounding text to make it unique, or pass replaceAll: true to replace all of them.`,
      };
    }

    const newText = args.newString.replace(/\r\n/g, "\n");
    const replaced =
      args.replaceAll === true
        ? normalized.split(oldText).join(newText)
        : normalized.replace(oldText, () => newText);
    const restored =
      eol === "\r\n" ? replaced.replace(/\n/g, "\r\n") : replaced;

    try {
      await writeFile(target, (hasBom ? UTF8_BOM : "") + restored, "utf8");
    } catch (cause) {
      return { ok: false, error: describeFsError(cause, target) };
    }

    const replacedCount = args.replaceAll === true ? matches : 1;
    return {
      ok: true,
      output: `edited ${args.path} (${replacedCount} replacement${replacedCount === 1 ? "" : "s"}).`,
    };
  },
};

/** CRLF wins only when it is the dominant line ending; otherwise the file is LF. */
function detectEol(text: string): "\r\n" | "\n" {
  const crlf = (text.match(/\r\n/g) ?? []).length;
  if (crlf === 0) return "\n";
  const lone = (text.match(/\n/g) ?? []).length - crlf;
  return crlf >= lone ? "\r\n" : "\n";
}

function countOccurrences(haystack: string, needle: string): number {
  let count = 0;
  let index = haystack.indexOf(needle);
  while (index !== -1) {
    count += 1;
    index = haystack.indexOf(needle, index + needle.length);
  }
  return count;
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
