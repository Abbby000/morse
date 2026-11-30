import type { AssembledContext, ContextFragment } from "./types";

export function estimateTokens(text: string): number {
  return Math.ceil(text.length / 4);
}

export function assembleContext(
  fragments: readonly ContextFragment[],
  budgetTokens: number,
): AssembledContext {
  const sorted = [...fragments].sort(
    (a, b) => b.priority - a.priority || a.id.localeCompare(b.id),
  );
  const included: string[] = [];
  const dropped: string[] = [];
  const parts: string[] = [];
  let used = 0;

  for (const fragment of sorted) {
    const cost = estimateTokens(fragment.text);
    if (used + cost > budgetTokens) {
      dropped.push(fragment.id);
      continue;
    }
    used += cost;
    included.push(fragment.id);
    parts.push(fragment.text.trim());
  }

  return {
    text: parts.filter((part) => part !== "").join("\n\n"),
    included,
    dropped,
  };
}
