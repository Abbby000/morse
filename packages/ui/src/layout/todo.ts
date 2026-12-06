/**
 * Todo list model for the plan pane. Pure data and layout math copied from
 * the plan pane rules: a show-done filter, empty-state messages, and a
 * height clamped to ten rows and fifteen percent of the view.
 */

export type TodoStatus = "pending" | "in_progress" | "completed" | "cancelled";

export type TodoItem = {
  readonly text: string;
  readonly status: TodoStatus;
};

/** Items to draw. With show-done off, completed and cancelled drop out. */
export function visibleTodos(
  items: readonly TodoItem[],
  showDone = true,
): TodoItem[] {
  if (showDone) return [...items];
  return items.filter(
    (item) => item.status === "pending" || item.status === "in_progress",
  );
}

/**
 * The empty-state line when nothing is visible, or null when rows draw.
 * Counts describe every item, including the ones the filter hides.
 */
export function todoEmptyMessage(
  items: readonly TodoItem[],
  showDone = true,
): string | null {
  if (visibleTodos(items, showDone).length > 0) return null;
  if (items.length === 0) return "No todo items.";
  const done = items.filter((item) => item.status === "completed").length;
  const cancelled = items.filter((item) => item.status === "cancelled").length;
  if (done > 0 && cancelled > 0) return `${done} done. ${cancelled} cancelled.`;
  if (cancelled > 0) return `${cancelled} cancelled.`;
  if (done > 0) return "All done.";
  return "No todo items.";
}

/**
 * Pane height in rows. Hidden is zero. A visible but empty pane takes one
 * row. Otherwise the visible count, clamped to ten rows and to fifteen
 * percent of the view height with a floor of one.
 */
export function todoPaneHeight(
  visibleCount: number,
  viewHeight: number,
  hidden: boolean,
): number {
  if (hidden) return 0;
  if (visibleCount <= 0) return 1;
  const byView = Math.max(1, Math.floor(viewHeight * 0.15));
  return Math.max(1, Math.min(visibleCount, 10, byView));
}
