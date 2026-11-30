import type { HistoryState } from "../types";

function promptIndexes(entries: readonly string[]): readonly number[] {
  return entries.flatMap((entry, index) =>
    entry.trim() === "" ? [] : [index],
  );
}

export function applyHistory(
  history: HistoryState,
  direction: -1 | 1,
  draft: string,
): HistoryState {
  const indexes = promptIndexes(history.entries);
  if (indexes.length === 0) return history;
  if (direction === -1) {
    if (history.mode === "draft") {
      return {
        entries: history.entries,
        draft,
        mode: "recalled",
        index: indexes[indexes.length - 1]!,
      };
    }
    const previous = indexes.filter((index) => index < history.index).at(-1);
    if (previous === undefined) return history;
    return { ...history, index: previous };
  }
  if (history.mode === "draft") return history;
  const next = indexes.find((index) => index > history.index);
  if (next === undefined) {
    const edited = draft !== historyText(history);
    return {
      entries: history.entries,
      draft: edited ? draft : history.draft,
      mode: "draft",
    };
  }
  return { ...history, index: next };
}

export function historyText(history: HistoryState): string {
  if (history.mode === "draft") return history.draft;
  return history.entries[history.index] ?? history.draft;
}

export function draftHistory(
  history: HistoryState,
  draft: string,
): HistoryState {
  return { entries: history.entries, draft, mode: "draft" };
}
