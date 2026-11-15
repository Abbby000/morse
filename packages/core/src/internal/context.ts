import type { HistoryItem, Usage } from "./types";

export type ContextTracker = {
  record(usage: Usage): void;
  lastInputTokens(): number;
  reset(): void;
};

export function createContextTracker(): ContextTracker {
  let inputTokens = 0;
  let outputTokens = 0;
  return {
    record(usage) {
      inputTokens = usage.inputTokens;
      outputTokens = usage.outputTokens;
    },
    lastInputTokens() {
      return inputTokens;
    },
    reset() {
      inputTokens = 0;
      outputTokens = 0;
    },
  };
}

export function estimateTokens(history: readonly HistoryItem[]): number {
  let characters = 0;
  for (const item of history) {
    if ("kind" in item) {
      characters += item.call.name.length;
      characters += item.result.ok
        ? item.result.output.length
        : item.result.error.length;
      continue;
    }
    characters += item.text.length;
  }
  return Math.ceil(characters / 4);
}

/** A group is one user message and everything the model did in answer to it. */
export function groupHistory(history: readonly HistoryItem[]): HistoryItem[][] {
  const groups: HistoryItem[][] = [];
  for (const item of history) {
    const startsGroup = !("kind" in item) && item.role === "user";
    if (startsGroup || groups.length === 0) {
      groups.push([item]);
      continue;
    }
    groups[groups.length - 1]!.push(item);
  }
  return groups;
}

/** Drops whole groups from the oldest end, so a tool call never loses its result. */
export function compact(
  history: readonly HistoryItem[],
  budgetTokens: number,
): { items: HistoryItem[]; removed: number } {
  const groups = groupHistory(history);
  let removed = 0;
  while (groups.length > 1 && estimateTokens(groups.flat()) > budgetTokens) {
    groups.shift();
    removed += 1;
  }
  return { items: groups.flat(), removed };
}
