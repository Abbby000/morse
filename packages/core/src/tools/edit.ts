import { z } from "zod";
import { createMutationCheckpoint } from "../agent/checkpoint";
import type { Tool } from "../agent/types";
import { resolveInside } from "./paths";
import {
  BINARY_PROBE_BYTES,
  UTF8_BOM,
  describeFsError,
  detectEol,
  hashBytes,
  looksBinary,
  restoreText,
  stripBom,
} from "./textfile";

const EditArgsSchema = z.strictObject({
  path: z.string().min(1),
  edits: z
    .array(
      z.strictObject({
        oldString: z.string(),
        newString: z.string(),
        replaceAll: z.boolean().optional(),
      }),
    )
    .min(1),
});

type EditArgs = z.infer<typeof EditArgsSchema>;

export const editTool: Tool<EditArgs> = {
  name: "edit",
  description:
    "Apply one or more exact-string replacements to one text file. Each edit is matched against the file as it stands after the earlier edits. The file's line endings (CRLF or LF) and byte-order mark are detected once and restored on write. Each oldString must appear exactly once unless replaceAll is true. If any edit fails, the file is left unchanged. Relative paths resolve against the working directory.",
  schema: EditArgsSchema,
  async execute(args, ctx) {
    const resolved = await resolveInside(ctx.cwd, args.path, ctx.sandbox);
    if (!resolved.ok) return { ok: false, error: resolved.error };
    const target = resolved.path;

    let bytes: Buffer;
    try {
      bytes = await ctx.fs.readFile(target);
    } catch (cause) {
      return { ok: false, error: describeFsError(cause, target) };
    }

    if (looksBinary(bytes)) {
      return {
        ok: false,
        error: `${target} looks binary: a NUL byte appears in the first ${BINARY_PROBE_BYTES} bytes. This tool only edits text.`,
      };
    }

    if (ctx.worldModel !== undefined) {
      const receipt = ctx.worldModel.receiptFor(target);
      if (receipt === undefined) {
        return {
          ok: false,
          error: `${target} has not been read yet in this session. Read it with the read tool before editing, so the edit is checked against the current content.`,
        };
      }
      ctx.worldModel.observeFile(target, hashBytes(bytes));
      if (ctx.worldModel.isReceiptStale(receipt.id) === true) {
        return {
          ok: false,
          error: `${target} changed since it was last read. Read it again before editing, so no outside change is overwritten.`,
        };
      }
    }

    const raw = bytes.toString("utf8");
    const stripped = stripBom(raw);
    const eol = detectEol(stripped.text);
    let body = stripped.text.replace(/\r\n/g, "\n");

    let replacedCount = 0;
    for (let index = 0; index < args.edits.length; index += 1) {
      const edit = args.edits[index]!;
      let oldText = edit.oldString.replace(/\r\n/g, "\n");
      if (oldText.startsWith(UTF8_BOM))
        oldText = oldText.slice(UTF8_BOM.length);
      if (oldText === "") {
        return {
          ok: false,
          error: `edits[${index}].oldString must not be empty. Copy the exact text to replace, including its indentation.`,
        };
      }

      const matches = countOccurrences(body, oldText);
      if (matches === 0) {
        return {
          ok: false,
          error: `edits[${index}].oldString was not found in ${target}. Read the file again and copy the exact text, including indentation and line endings.`,
        };
      }
      if (matches > 1 && edit.replaceAll !== true) {
        return {
          ok: false,
          error: `edits[${index}].oldString matched ${matches} times in ${target}. Include more surrounding text to make it unique, or pass replaceAll: true to replace all of them.`,
        };
      }

      const newText = edit.newString.replace(/\r\n/g, "\n");
      body =
        edit.replaceAll === true
          ? body.split(oldText).join(newText)
          : body.replace(oldText, () => newText);
      replacedCount += edit.replaceAll === true ? matches : 1;
    }

    const written = restoreText(body, eol, stripped.hadBom);
    const checkpoint = createMutationCheckpoint(ctx.fs);
    try {
      await checkpoint.snapshot(target);
    } catch (cause) {
      return { ok: false, error: describeFsError(cause, target) };
    }
    try {
      await ctx.fs.writeFile(target, written);
    } catch (cause) {
      await checkpoint.rollback().catch(() => undefined);
      return { ok: false, error: describeFsError(cause, target) };
    }
    checkpoint.discard();
    ctx.worldModel?.observeFile(
      target,
      hashBytes(Buffer.from(written, "utf8")),
    );

    const editWord = args.edits.length === 1 ? "edit" : "edits";
    return {
      ok: true,
      output: `edited ${args.path} (${args.edits.length} ${editWord}, ${replacedCount} replacement${replacedCount === 1 ? "" : "s"}).`,
    };
  },
};

function countOccurrences(haystack: string, needle: string): number {
  let count = 0;
  let index = haystack.indexOf(needle);
  while (index !== -1) {
    count += 1;
    index = haystack.indexOf(needle, index + needle.length);
  }
  return count;
}
