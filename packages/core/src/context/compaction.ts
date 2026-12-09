import { stableStringify } from "../agent/stable-json";
import type { HistoryItem, Usage } from "../agent/types";

export type ContextTracker = {
  record(usage: Usage): void;
  lastInputTokens(): number;
  reset(): void;
};

export function createContextTracker(): ContextTracker {
  let inputTokens = 0;
  return {
    record(usage) {
      inputTokens = Math.max(0, usage.inputTokens);
    },
    lastInputTokens() {
      return inputTokens;
    },
    reset() {
      inputTokens = 0;
    },
  };
}

export function estimateTokens(history: readonly HistoryItem[]): number {
  let characters = 0;
  for (const item of history) {
    if ("kind" in item) {
      characters += item.call.name.length;
      characters += stableStringify(item.call).length;
      characters += item.result.ok
        ? item.result.output.length
        : item.result.error.length;
      continue;
    }
    characters += item.text.length;
    if ("continuation" in item && item.continuation !== undefined) {
      characters += stableStringify(item.continuation).length;
    }
  }
  return Math.ceil(characters / 4);
}

/** A group is one user message and everything the model did in answer to it. */
export function groupHistory(history: readonly HistoryItem[]): HistoryItem[][] {
  const groups: HistoryItem[][] = [];
  for (const item of history) {
    const startsGroup =
      !("kind" in item) && (item.role === "user" || item.role === "summary");
    if (startsGroup || groups.length === 0) {
      groups.push([item]);
      continue;
    }
    const last = groups[groups.length - 1];
    if (last === undefined) groups.push([item]);
    else last.push(item);
  }
  return groups;
}

export type CompactionPlan = {
  keep: HistoryItem[];
  drop: HistoryItem[];
};

/**
 * Keeps the newest groups that fit the budget and hands the rest to the
 * summarizer. The newest group is always kept, so a tool call never loses its
 * result and the current task survives. A group containing a retained item is
 * kept whole even when it exceeds the budget.
 */
export function planCompaction(
  history: readonly HistoryItem[],
  budgetTokens: number,
  summaryAllowance = 2000,
  retain?: (item: HistoryItem) => boolean,
): CompactionPlan | null {
  const groups = groupHistory(history);
  const keep: HistoryItem[][] = [];
  const drop: HistoryItem[][] = [];
  let size = 0;
  let overBudget = false;
  for (let index = groups.length - 1; index >= 0; index -= 1) {
    const group = groups[index];
    if (group === undefined) continue;
    const pinned = group.some((item) => retain?.(item) === true);
    const cost = estimateTokens(group);
    if (!pinned && !overBudget && keep.length > 0) {
      if (size + cost + summaryAllowance > budgetTokens) overBudget = true;
    }
    if (!pinned && overBudget) {
      drop.unshift(group);
      continue;
    }
    keep.unshift(group);
    size += cost;
  }
  if (keep.length === groups.length) return null;
  return { keep: keep.flat(), drop: drop.flat() };
}

/** Plain-text transcript, used as the input to the summarizer. */
export function digest(history: readonly HistoryItem[]): string {
  const lines: string[] = [];
  for (const item of history) {
    if ("kind" in item) {
      const outcome = item.result.ok
        ? item.result.output
        : `ERROR ${item.result.error}`;
      lines.push(`tool ${item.call.name}: ${outcome}`);
      continue;
    }
    if (item.role === "assistant") {
      lines.push(`assistant: ${item.text}`);
      continue;
    }
    if (item.role === "summary") {
      lines.push(`summary: ${item.text}`);
      continue;
    }
    lines.push(`user: ${item.text}`);
  }
  return lines.join("\n");
}
