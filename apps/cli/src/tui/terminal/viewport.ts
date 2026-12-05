import type { TranscriptItem } from "../types";

/** Composer rules and line, status bar, and the bottom inset. */
export const TRANSCRIPT_CHROME_ROWS = 5;

export function transcriptCapacity(
  rows: number,
  phaseRows = 0,
  chromeRows = TRANSCRIPT_CHROME_ROWS,
): number {
  return Math.max(1, rows - chromeRows - phaseRows);
}

function countLines(text: string): number {
  return text.split("\n").length;
}

export function transcriptLines(item: TranscriptItem): number {
  switch (item.kind) {
    case "user":
      return countLines(item.text) + 2;
    case "assistant":
      return Math.max(1, countLines(item.text)) + 2;
    case "reasoning":
      return Math.min(4, countLines(item.text)) + 2;
    case "tool_group":
      return item.calls.length + 2;
    case "system":
      return Math.max(2, countLines(item.text));
    case "run_summary":
      return 3;
  }
}

export type TranscriptWindow<T> = {
  readonly items: readonly T[];
  readonly hiddenOlder: number;
};

export function windowTranscript<T>(
  items: readonly T[],
  lines: (item: T) => number,
  capacity: number,
  offset: number,
  pinnedIndex = -1,
): TranscriptWindow<T> {
  if (offset === 0 && pinnedIndex >= 0 && pinnedIndex < items.length) {
    const pinned = items.slice(pinnedIndex);
    const height = pinned.reduce(
      (sum, item) => sum + Math.max(1, lines(item)),
      0,
    );
    if (height <= capacity) {
      return { items: pinned, hiddenOlder: pinnedIndex };
    }
  }

  const chosen: T[] = [];
  let cursor = items.length - 1;
  let used = 0;
  // Scrolling can report one step beyond the oldest item (especially with
  // trackpad wheel events). Keep the oldest item visible instead of rendering
  // an empty transcript.
  const effectiveOffset = Math.min(offset, Math.max(0, items.length - 1));
  let skipped = 0;
  while (cursor >= 0) {
    const item = items[cursor];
    if (item === undefined) break;
    if (skipped < effectiveOffset) {
      skipped += 1;
      cursor -= 1;
      continue;
    }
    const itemHeight = Math.max(1, lines(item));
    if (used + itemHeight > capacity && used > 0) break;
    chosen.push(item);
    used += itemHeight;
    cursor -= 1;
  }
  return { items: chosen.reverse(), hiddenOlder: cursor + 1 };
}
