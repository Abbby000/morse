import type { Tone } from "../theme/tones";
import type { ToolCallView, ToolResultView } from "./types";

export type DetailLine = {
  readonly text: string;
  readonly tone: Tone;
  readonly kind?: "diff";
  readonly oldText?: string;
  readonly newText?: string;
};

export type CallDetail<T extends ToolCallView> = {
  readonly call: T;
  readonly lines: readonly DetailLine[];
};

/** The one-line title a call renders as, plus whether it reads quieter. */
export type ToolHeading = {
  readonly text: string;
  readonly muted: boolean;
};

/** The per-tool line budget the detail renderer should spend on one call. */
export function toolDetailLimit(name: string): number {
  switch (name) {
    case "bash":
      return 3;
    case "search":
      return 2;
    case "write":
      return 5;
    default:
      return 2;
  }
}

function stringArg(call: ToolCallView, key: string): string | undefined {
  const value = call.info.args[key];
  return typeof value === "string" ? value : undefined;
}

function firstFilePath(call: ToolCallView): string | undefined {
  const files = call.info.args["files"];
  if (!Array.isArray(files)) return undefined;
  const first: unknown = files[0];
  if (first === null || typeof first !== "object") return undefined;
  if (!("path" in first) || typeof first.path !== "string") return undefined;
  return first.path;
}

/**
 * The heading one call renders as, such as "read a.ts" or "ran git status".
 *
 * The verb tense follows the phase: a running call reads in the present ("running
 * git status", "reading a.ts") and a settled call reads past ("ran git status",
 * "read a.ts"), the same way the run headline does.
 */
export function toolHeading(call: ToolCallView): ToolHeading {
  const name = call.info.name;
  if (name === "bash" || name === "shell") {
    const arg = stringArg(call, "command") ?? call.summary;
    return {
      text: call.phase === "running" ? `running ${arg}` : `ran ${arg}`,
      muted: false,
    };
  }
  if (name === "read") {
    const arg = stringArg(call, "path") ?? call.summary;
    return {
      text: call.phase === "running" ? `reading ${arg}` : `read ${arg}`,
      muted: true,
    };
  }
  if (name === "edit") {
    const arg = stringArg(call, "path") ?? call.summary;
    return {
      text: call.phase === "running" ? `editing ${arg}` : `edit ${arg}`,
      muted: false,
    };
  }
  if (name === "write") {
    const arg = firstFilePath(call) ?? call.summary;
    return {
      text: call.phase === "running" ? `writing ${arg}` : `write ${arg}`,
      muted: false,
    };
  }
  if (name === "search" || name === "grep") {
    const arg =
      stringArg(call, "pattern") ?? stringArg(call, "query") ?? call.summary;
    return {
      text: call.phase === "running" ? `searching ${arg}` : `search ${arg}`,
      muted: false,
    };
  }
  return {
    text: `${name} ${call.summary}`.trim(),
    muted: false,
  };
}

/** The lines worth showing under a tool line in the append-only renderer. */
export function toolResultLines(
  name: string,
  result: ToolResultView,
): string[] {
  if (!result.ok) {
    return result.error.split("\n").filter((line) => line.trim().length > 0);
  }
  const lines = result.output
    .split("\n")
    .filter((line) => line.trim().length > 0);
  switch (name) {
    case "read":
      return [`${lines.length} lines`];
    case "edit":
    case "write":
      return lines.length > 0 ? lines : ["done"];
    default:
      return lines;
  }
}

/**
 * Details for one call. Quiet tools stay silent on success so a group can be
 * read as one headline. Every failure keeps its message.
 */
export function toolDetailLines(call: ToolCallView, limit = 2): DetailLine[] {
  const result = call.result;
  if (call.phase === "denied") {
    return [{ text: "denied by you", tone: "warning" }];
  }
  if (result === undefined) return [];
  if (!result.ok) {
    return result.error
      .split("\n")
      .map((text) => text.trim())
      .filter((text) => text.length > 0)
      .slice(0, limit)
      .map((text) => ({ text, tone: "danger" as const }));
  }

  const name = call.info.name;
  const lines = result.output
    .split("\n")
    .map((text) => text.trimEnd())
    .filter((text) => text.trim().length > 0);

  if (name === "read" || name === "list") return [];
  if (name === "edit") return editDiffLines(call);
  if (name === "write") return writeContentLines(call);
  if (
    name === "search" ||
    name === "grep" ||
    name === "glob" ||
    name === "rg" ||
    name === "fd"
  ) {
    return lines.slice(0, 2).map((text) => ({ text, tone: "muted" as const }));
  }
  if (name === "bash") {
    if (lines.length === 0) return [{ text: "no output", tone: "faint" }];
    return lines.slice(0, 3).map((text) => ({
      text,
      tone: /^exit code: [1-9]/.test(text)
        ? ("danger" as const)
        : ("muted" as const),
    }));
  }
  return lines
    .slice(0, limit)
    .map((text) => ({ text, tone: "muted" as const }));
}

function writeContentLines(call: ToolCallView): DetailLine[] {
  const files = call.info.args["files"];
  if (!Array.isArray(files)) return [];
  const file: unknown = files[0];
  if (file === null || typeof file !== "object" || !("content" in file)) {
    return [];
  }
  const content = typeof file.content === "string" ? file.content : "";
  return content
    .split("\n")
    .map((text: string) => text.trimEnd())
    .filter((text: string) => text.trim().length > 0)
    .slice(0, 5)
    .map((text: string) => ({ text, tone: "muted" as const }));
}

function editDiffLines(call: ToolCallView): DetailLine[] {
  const edits = call.info.args["edits"];
  if (!Array.isArray(edits) || edits.length === 0) return [];
  const rows: DetailLine[] = [];
  for (const edit of edits) {
    const entry: unknown = edit;
    if (entry === null || typeof entry !== "object") continue;
    const oldText =
      "oldString" in entry && typeof entry.oldString === "string"
        ? entry.oldString
        : "";
    const newText =
      "newString" in entry && typeof entry.newString === "string"
        ? entry.newString
        : "";
    const oldLines = oldText.split("\n").map((line: string) => line.trimEnd());
    const newLines = newText.split("\n").map((line: string) => line.trimEnd());
    const count = Math.max(oldLines.length, newLines.length);
    for (let index = 0; index < count; index += 1) {
      rows.push({
        text: "",
        tone: "muted",
        kind: "diff",
        oldText: oldLines[index] ?? "",
        newText: newLines[index] ?? "",
      });
    }
    if (rows.length >= 5) break;
  }
  return rows.slice(0, 5);
}

/**
 * Details for a whole group, with a shared budget so a chatty command cannot
 * push the transcript off screen.
 */
export function groupDetails<T extends ToolCallView>(
  group: { readonly calls: readonly T[] },
  options: { readonly perCall?: number; readonly total?: number } = {},
): { readonly details: CallDetail<T>[]; readonly hidden: number } {
  const perCall = options.perCall ?? 3;
  const total = options.total ?? 12;
  const details: CallDetail<T>[] = [];
  let used = 0;
  let hidden = 0;
  for (const call of group.calls) {
    const lines = toolDetailLines(call, perCall);
    const room = Math.max(0, total - used);
    const shown = lines.slice(0, room);
    hidden += lines.length - shown.length;
    used += shown.length;
    details.push({ call, lines: shown });
  }
  return { details, hidden };
}
