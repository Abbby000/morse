import type { HistoryState } from "../types";

export function applyHistory(
  history: HistoryState,
  direction: -1 | 1,
  draft: string,
): HistoryState {
  if (history.entries.length === 0) return history;
  if (direction === -1) {
    if (history.mode === "draft") {
      return {
        entries: history.entries,
        draft,
        mode: "recalled",
        index: history.entries.length - 1,
      };
    }
    if (history.index === 0) return history;
    return { ...history, index: history.index - 1 };
  }
  if (history.mode === "draft") return history;
  const next = history.index + 1;
  if (next >= history.entries.length) {
    return { entries: history.entries, draft: history.draft, mode: "draft" };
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
