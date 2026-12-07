import type { ToolResult } from "../agent/types";

/**
 * Char budget for one successful tool output once dispatch caps it.
 *
 * The local shell runner stops collecting command output at 100000 chars
 * and marks the truncation itself. A 30000 char budget here stays well
 * under that runner cap, so head and tail together keep roughly the
 * first and last thirds of work a 100000 char runner output can still
 * deliver, without spending a whole context window on one tool result.
 */
export const DEFAULT_MAX_TOOL_OUTPUT_CHARS = 30000;

/**
 * Where a capped result keeps its full text so a later reader can expand
 * the reference in the capped marker. A reference is only valid for the
 * store instance that issued it. Stores are process-local and unbounded
 * in this slice: nothing here persists or evicts.
 */
export type OutputStore = {
  /** Stores `text` and returns the reference that expands back to it. */
  put(text: string): string;
  /** Returns the full text behind `ref`, or undefined when unknown. */
  expand(ref: string): string | undefined;
};

export type ToolOutputLimits = {
  /**
   * Char budget for the capped output, marker included. Defaults to
   * DEFAULT_MAX_TOOL_OUTPUT_CHARS.
   */
  maxChars?: number;
  /**
   * Store that receives the full text before capping. Without a store the
   * marker still names the deterministic content reference, but no reader
   * can expand it until some store has stored the same text.
   */
  store?: OutputStore;
};

/**
 * In-memory OutputStore keyed by a deterministic content hash.
 *
 * Putting the same text twice returns the same reference. Two different
 * texts that hash-collide get distinct references in this store, so an
 * expansion never returns another output's text.
 */
export class InMemoryOutputStore implements OutputStore {
  readonly #byRef = new Map<string, string>();

  put(text: string): string {
    const base = outputRefFor(text);
    let ref = base;
    let suffix = 2;
    while (this.#byRef.has(ref) && this.#byRef.get(ref) !== text) {
      ref = `${base}-${suffix}`;
      suffix += 1;
    }
    this.#byRef.set(ref, text);
    return ref;
  }

  expand(ref: string): string | undefined {
    return this.#byRef.get(ref);
  }
}

export function createOutputStore(): OutputStore {
  return new InMemoryOutputStore();
}

/**
 * Caps a successful tool result at the configured char budget.
 *
 * Results at or under the budget, and every error result, pass through
 * unchanged. Over budget, the output keeps its head and tail around a
 * marker that names the budget, the full size, and the expand reference.
 * The capped output is at most the budget, marker included, whenever the
 * budget can hold the marker at all.
 */
export function capToolOutput(
  result: ToolResult,
  limits: ToolOutputLimits = {},
): ToolResult {
  if (!result.ok) return result;
  const cap = limits.maxChars ?? DEFAULT_MAX_TOOL_OUTPUT_CHARS;
  const total = result.output.length;
  if (total <= cap) return result;
  const ref = limits.store?.put(result.output) ?? outputRefFor(result.output);
  const marker = `[output capped at ${cap} of ${total} chars; full output available via the expand reference ${ref}]`;
  const keep = Math.max(0, cap - marker.length - 2);
  const headLength = Math.ceil(keep / 2);
  const tailLength = keep - headLength;
  const head = result.output.slice(0, headLength);
  const tail = tailLength > 0 ? result.output.slice(total - tailLength) : "";
  return { ok: true, output: `${head}\n${marker}\n${tail}` };
}

/**
 * A char range inside stored output. `start` is a char offset and `end`
 * is an exclusive char offset. An omitted `end` means the end of text.
 */
export type OutputRange = {
  start: number;
  end?: number;
};

/**
 * Returns the full text behind `ref` in `store`, or undefined.
 *
 * With a range, returns exactly `text.slice(start, end)`. The range
 * must use integer offsets inside the stored text. Any other range
 * returns undefined, the same as an unknown reference, so a caller
 * never mistakes a clamped slice for the range it asked for.
 */
export function expandToolOutput(
  store: OutputStore,
  ref: string,
  range?: OutputRange,
): string | undefined {
  const text = store.expand(ref);
  if (text === undefined || range === undefined) return text;
  const end = range.end ?? text.length;
  if (
    !Number.isInteger(range.start) ||
    !Number.isInteger(end) ||
    range.start < 0 ||
    range.start > text.length ||
    end < range.start ||
    end > text.length
  ) {
    return undefined;
  }
  return text.slice(range.start, end);
}

/**
 * FNV-1a hash of the text as a bare reference, before any store exists.
 *
 * Deterministic across stores and runs, and cheap on large outputs. It
 * is a lookup key, not a security digest, which is why the store above
 * separates colliding texts instead of trusting the hash alone.
 */
function outputRefFor(text: string): string {
  let hash = 0x811c9dc5;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return `tool-output:${(hash >>> 0).toString(16).padStart(8, "0")}`;
}
