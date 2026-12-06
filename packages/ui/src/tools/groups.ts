import { truncate } from "../layout/format";
import { GLYPH } from "../theme/glyphs";
import type { Tone } from "../theme/tones";
import { callFileName } from "./summary";
import {
  classifyTool,
  TOOL_SPECS,
  type ToolIntent,
  type ToolSpec,
} from "./specs";
import type { ToolCallView } from "./types";

export type ToolGroupKind = ToolIntent;
export type ToolGroupSpec = ToolSpec;

export const TOOL_GROUPS = TOOL_SPECS;

export type ToolGroup<T extends ToolCallView = ToolCallView> = {
  readonly kind: ToolGroupKind;
  readonly spec: ToolGroupSpec;
  readonly calls: readonly T[];
  readonly running: boolean;
};

export const MAX_GROUP_DETAIL_LINES = 12;

/** Collapses consecutive calls that share an intent. Order is preserved. */
export function groupToolCalls<T extends ToolCallView>(
  calls: readonly T[],
): ToolGroup<T>[] {
  const buckets: Array<{
    kind: ToolIntent;
    spec: ToolSpec;
    calls: T[];
  }> = [];
  for (const call of calls) {
    const spec = classifyTool(call.info.name);
    const current = buckets.at(-1);
    if (current !== undefined && current.kind === spec.intent) {
      current.calls.push(call);
      continue;
    }
    buckets.push({ kind: spec.intent, spec, calls: [call] });
  }
  return buckets.map((bucket) => ({
    ...bucket,
    running: bucket.calls.some((call) => call.phase === "running"),
  }));
}

export type ToolHeadlinePart = {
  readonly verb: string;
  readonly target: string;
};

function headlinePart(
  kind: ToolIntent,
  calls: readonly ToolCallView[],
): ToolHeadlinePart {
  const spec = TOOL_SPECS[kind];
  const single = calls.length === 1;
  const running = calls.some((call) => call.phase === "running");
  let target: string;
  if (single && (kind === "edit" || kind === "write")) {
    const first = calls[0];
    target =
      (first !== undefined ? callFileName(first) : null) ?? `1 ${spec.noun[0]}`;
  } else if (single && (kind === "execute" || kind === "other")) {
    target = `a ${spec.noun[0]}`;
  } else {
    target = `${calls.length} ${single ? spec.noun[0] : spec.noun[1]}`;
  }
  return { verb: running ? spec.present : spec.past, target };
}

/** The group's one-line title, such as "Read 3 files". */
export function groupHeadline(group: ToolGroup, width?: number): string {
  const part = headlinePart(group.kind, group.calls);
  const title = `${part.verb} ${part.target}`;
  return width === undefined ? title : truncate(title, width);
}

/** Headline segments split into the intent verb and the thing it counts. */
export function toolRunHeadlineParts<T extends ToolCallView>(
  calls: readonly T[],
): ToolHeadlinePart[] {
  const buckets = new Map<ToolIntent, T[]>();
  for (const call of calls) {
    const kind = classifyTool(call.info.name).intent;
    const bucket = buckets.get(kind);
    if (bucket === undefined) buckets.set(kind, [call]);
    else bucket.push(call);
  }
  return [...buckets].map(([kind, bucket]) => headlinePart(kind, bucket));
}

export type VerbHeaderSegment = {
  readonly verb: string;
  readonly count: number;
  readonly noun: string;
};

export type VerbGroupHeader = {
  readonly segments: readonly VerbHeaderSegment[];
  readonly failed: number;
  readonly running: boolean;
};

/**
 * Grok verb-group header data (`verb_group.rs`): buckets in first-appearance
 * order, each segment a verb with its count and noun. Any running call flips
 * every bucket to present tense. Failures count separately for the suffix.
 */
export function verbGroupHeader<T extends ToolCallView>(
  calls: readonly T[],
): VerbGroupHeader {
  const buckets = new Map<ToolIntent, T[]>();
  for (const call of calls) {
    const kind = classifyTool(call.info.name).intent;
    const bucket = buckets.get(kind);
    if (bucket === undefined) buckets.set(kind, [call]);
    else bucket.push(call);
  }
  const running = calls.some((call) => call.phase === "running");
  const segments = [...buckets].map(([kind, bucket]) => {
    const spec = TOOL_SPECS[kind];
    return {
      verb: running ? spec.present : spec.past,
      count: bucket.length,
      noun: bucket.length === 1 ? spec.noun[0] : spec.noun[1],
    };
  });
  const failed = calls.filter(
    (call) => call.phase === "failed" || call.phase === "denied",
  ).length;
  return { segments, failed, running };
}

/** The header line, such as "Reading 2 files, Listed 1 folder · 1 failed". */
export function verbGroupHeaderText<T extends ToolCallView>(
  calls: readonly T[],
  width?: number,
): string {
  const header = verbGroupHeader(calls);
  const body = header.segments
    .map((part) => `${part.verb} ${part.count} ${part.noun}`)
    .join(", ");
  const text = header.failed > 0 ? `${body} · ${header.failed} failed` : body;
  return width === undefined ? text : truncate(text, width);
}

/** One headline for a whole run, with a count for each intent it used. */
export function toolRunHeadline<T extends ToolCallView>(
  calls: readonly T[],
): string {
  return toolRunHeadlineParts(calls)
    .map((part) => `${part.verb} ${part.target}`)
    .join(", ");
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
