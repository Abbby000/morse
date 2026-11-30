import type { Tone } from "../tones";
import type { ToolCallView, ToolResultView } from "./types";

export type DetailLine = { readonly text: string; readonly tone: Tone };

export type CallDetail<T extends ToolCallView> = {
  readonly call: T;
  readonly lines: readonly DetailLine[];
};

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

  if (
    name === "read" ||
    name === "list" ||
    name === "search" ||
    name === "grep" ||
    name === "glob"
  ) {
    return [];
  }
  if (name === "edit") {
    return lines.slice(0, 1).map((text) => ({ text, tone: "muted" as const }));
  }
  if (name === "write") {
    if (lines.length > 0) {
      return lines
        .slice(0, limit)
        .map((text) => ({ text, tone: "muted" as const }));
    }
    const files = Array.isArray(call.info.args["files"])
      ? call.info.args["files"].length
      : 0;
    return [
      {
        text: files === 1 ? "wrote 1 file" : `wrote ${files} files`,
        tone: "muted",
      },
    ];
  }
  if (name === "bash") {
    if (lines.length === 0) return [{ text: "no output", tone: "faint" }];
    return lines.slice(-limit).map((text) => ({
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

/**
 * Details for a whole group, with a shared budget so a chatty command cannot
 * push the transcript off screen.
 */
export function groupDetails<T extends ToolCallView>(
  group: { readonly calls: readonly T[] },
  options: { readonly perCall?: number; readonly total?: number } = {},
): { readonly details: CallDetail<T>[]; readonly hidden: number } {
  const perCall = options.perCall ?? 2;
  const total = options.total ?? 6;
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
