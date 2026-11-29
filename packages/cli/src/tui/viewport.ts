import type { TranscriptItem } from "./types";

export const TRANSCRIPT_CHROME_ROWS = 7;

export function transcriptCapacity(rows: number): number {
  return Math.max(1, rows - TRANSCRIPT_CHROME_ROWS);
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
      return 2;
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
): TranscriptWindow<T> {
  const chosen: T[] = [];
  let cursor = items.length - 1;
  let used = 0;
  let skipped = 0;
  while (cursor >= 0) {
    const item = items[cursor];
    if (item === undefined) break;
    if (skipped < offset) {
      skipped += 1;
      cursor -= 1;
      continue;
    }
    const height = Math.max(1, lines(item));
    if (used + height > capacity && used > 0) break;
    chosen.push(item);
    used += height;
    cursor -= 1;
  }
  return { items: chosen.reverse(), hiddenOlder: cursor + 1 };
}
