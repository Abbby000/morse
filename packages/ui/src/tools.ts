/**
 * Tool presentation, shared by every interface.
 *
 * A run's tool calls are grouped by intent instead of printed one truncated
 * block at a time. The group is the unit a person reads: "Read 4 files",
 * then one row per call. Failures keep their detail; successes stay one line.
 */
import { truncate } from "./format";
import { GLYPH } from "./glyphs";
import type { Tone } from "./tones";

export type ToolResultView =
  | { readonly ok: true; readonly output: string }
  | { readonly ok: false; readonly error: string };

/** The shape a call needs to be presented. Core's call type satisfies it. */
export type ToolCallView = {
  readonly info: {
    readonly name: string;
    readonly args: Record<string, unknown>;
  };
  readonly phase: "running" | "done" | "failed" | "denied";
  readonly summary: string;
  readonly result?: ToolResultView | undefined;
};

export type ToolGroupKind = "read" | "edit" | "write" | "execute" | "other";

export type ToolGroupSpec = {
  readonly kind: ToolGroupKind;
  /** Present continuous, for a group that is still running. */
  readonly present: string;
  /** Past tense, for a settled group. */
  readonly past: string;
  readonly noun: readonly [singular: string, plural: string];
  readonly tools: readonly string[];
};

/** Four observed actions. Unknown tools borrow the `ran` verb as a fallback. */
export const TOOL_GROUPS: Readonly<Record<ToolGroupKind, ToolGroupSpec>> =
  Object.freeze({
    read: {
      kind: "read",
      present: "Reading",
      past: "Read",
      noun: ["file", "files"],
      tools: [
        "read",
        "list",
        "grep",
        "glob",
        "search",
        "find",
        "ls",
        "cat",
        "stat",
        "head",
        "tail",
        "tree",
        "rg",
        "fd",
        "view",
        "show",
        "inspect",
        "open",
        "fetch",
        "get",
        "lookup",
        "dir",
        "pwd",
        "info",
      ],
    },
    edit: {
      kind: "edit",
      present: "Editing",
      past: "Edited",
      noun: ["file", "files"],
      tools: [
        "edit",
        "multi_edit",
        "patch",
        "apply_patch",
        "update",
        "insert",
        "rename",
        "move",
        "mv",
        "delete",
        "remove",
        "rm",
        "chmod",
      ],
    },
    write: {
      kind: "write",
      present: "Writing",
      past: "Wrote",
      noun: ["file", "files"],
      tools: [
        "write",
        "create",
        "save",
        "new",
        "add",
        "mkdir",
        "touch",
        "copy",
        "cp",
      ],
    },
    execute: {
      kind: "execute",
      present: "Running",
      past: "Ran",
      noun: ["command", "commands"],
      tools: [
        "bash",
        "shell",
        "exec",
        "run",
        "test",
        "powershell",
        "cmd",
        "command",
        "sh",
        "zsh",
        "node",
        "python",
        "script",
        "eval",
        "spawn",
        "process",
        "task",
        "job",
      ],
    },
    other: {
      kind: "other",
      present: "Running",
      past: "Ran",
      noun: ["tool", "tools"],
      tools: [],
    },
  });

/** Which action a tool name belongs to. Unknown tools land in `other`. */
export function toolGroupKind(name: string): ToolGroupKind {
  const normalized = name.toLowerCase();
  for (const kind of ["read", "edit", "write", "execute"] as const) {
    if (TOOL_GROUPS[kind].tools.includes(normalized)) return kind;
  }
  return "other";
}

export type ToolGroup<T extends ToolCallView = ToolCallView> = {
  readonly kind: ToolGroupKind;
  readonly spec: ToolGroupSpec;
  readonly calls: readonly T[];
  readonly running: boolean;
};

export const MAX_GROUP_DETAIL_LINES = 6;

/** Collapses consecutive calls that share an intent. Order is preserved. */
export function groupToolCalls<T extends ToolCallView>(
  calls: readonly T[],
): ToolGroup<T>[] {
  const buckets: Array<{
    kind: ToolGroupKind;
    spec: ToolGroupSpec;
    calls: T[];
  }> = [];
  for (const call of calls) {
    const kind = toolGroupKind(call.info.name);
    const current = buckets.at(-1);
    if (current !== undefined && current.kind === kind) {
      current.calls.push(call);
      continue;
    }
    buckets.push({ kind, spec: TOOL_GROUPS[kind], calls: [call] });
  }
  return buckets.map((bucket) => ({
    ...bucket,
    running: bucket.calls.some((call) => call.phase === "running"),
  }));
}

/** The group's one-line title, such as "Read 3 files". */
export function groupHeadline(group: ToolGroup): string {
  const part = headlinePart(group.kind, group.calls);
  return `${part.verb} ${part.target}`;
}

/** The group marker and the status glyph a row earns. */
export function groupMarker(): string {
  return GLYPH.tool;
}

export function callStatusGlyph(call: ToolCallView): string {
  if (call.phase === "running") return GLYPH.active;
  if (call.phase === "failed" || call.phase === "denied") return GLYPH.failed;
  return GLYPH.done;
}

export function callStatusTone(call: ToolCallView): Tone {
  if (call.phase === "running") return "accent";
  if (call.phase === "failed" || call.phase === "denied") return "danger";
  return "success";
}

export function callsTone<T extends ToolCallView>(calls: readonly T[]): Tone {
  if (calls.some((call) => call.phase === "running")) return "accent";
  const failed = calls.some(
    (call) => call.phase === "failed" || call.phase === "denied",
  );
  return failed ? "danger" : "text";
}

export function groupTone(group: ToolGroup): Tone {
  return callsTone(group.calls);
}

export type ToolHeadlinePart = {
  readonly verb: string;
  readonly target: string;
};

/** The last path segment a call names, without its directories. */
function callFileName(call: ToolCallView): string | undefined {
  const path = call.info.args["path"];
  const value = typeof path === "string" ? path : call.summary;
  if (value.length === 0 || value.includes("\n")) return undefined;
  const segments = value.split(/[\\/]/).filter((part) => part.length > 0);
  const name = segments.at(-1);
  return name === undefined ? undefined : truncate(name, 40);
}

/** One verb and its target. Single edits and writes name the file. */
function headlinePart<T extends ToolCallView>(
  kind: ToolGroupKind,
  calls: readonly T[],
): ToolHeadlinePart {
  const spec = TOOL_GROUPS[kind];
  const single = calls.length === 1;
  const running = calls.some((call) => call.phase === "running");
  let target: string;
  if (single && (kind === "edit" || kind === "write")) {
    target = callFileName(calls[0]!) ?? `1 ${spec.noun[0]}`;
  } else if (single && (kind === "execute" || kind === "other")) {
    target = `a ${spec.noun[0]}`;
  } else {
    target = `${calls.length} ${single ? spec.noun[0] : spec.noun[1]}`;
  }
  return { verb: running ? spec.present : spec.past, target };
}

/** Headline segments split into the intent verb and the thing it counts. */
export function toolRunHeadlineParts<T extends ToolCallView>(
  calls: readonly T[],
): ToolHeadlinePart[] {
  const buckets = new Map<ToolGroupKind, T[]>();
  for (const call of calls) {
    const kind = toolGroupKind(call.info.name);
    const bucket = buckets.get(kind);
    if (bucket === undefined) buckets.set(kind, [call]);
    else bucket.push(call);
  }
  return [...buckets].map(([kind, bucket]) => headlinePart(kind, bucket));
}

/** One headline for a whole run, with a count for each intent it used. */
export function toolRunHeadline<T extends ToolCallView>(
  calls: readonly T[],
): string {
  return toolRunHeadlineParts(calls)
    .map((part) => `${part.verb} ${part.target}`)
    .join(", ");
}

/** The one argument a person reads for a tool call. */
export function summarizeToolArgs(
  name: string,
  args: Record<string, unknown>,
): string {
  if (typeof args["command"] === "string") return args["command"];
  if (typeof args["path"] === "string") return args["path"];
  if (name === "list")
    return typeof args["path"] === "string" ? args["path"] : ".";
  if (Array.isArray(args["files"])) {
    return args["files"]
      .map((file) => (file as { path?: unknown } | null)?.path)
      .filter((path): path is string => typeof path === "string")
      .join(", ");
  }
  if (typeof args["query"] === "string") return args["query"];
  const json = JSON.stringify(args);
  return json === undefined || json === "{}" ? "" : json;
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

export type DetailLine = { readonly text: string; readonly tone: Tone };

/**
 * Extra lines a call earns under its row. Successes stay quiet, failures keep
 * their message, and shell output shows its tail.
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

export type CallDetail<T extends ToolCallView> = {
  readonly call: T;
  readonly lines: readonly DetailLine[];
};

/**
 * Details for a whole group, with a total budget so a chatty command cannot
 * push the transcript off screen.
 */
export function groupDetails<T extends ToolCallView>(
  group: ToolGroup<T>,
  options: { readonly perCall?: number; readonly total?: number } = {},
): { readonly details: CallDetail<T>[]; readonly hidden: number } {
  const perCall = options.perCall ?? 2;
  const total = options.total ?? MAX_GROUP_DETAIL_LINES;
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
