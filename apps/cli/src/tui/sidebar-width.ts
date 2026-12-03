/** Breathing room between the left stick and the main pane. */
export const SIDEBAR_GAP = 0;

/**
 * The left stick takes 1m of a 4.5m-wide terminal, which is two ninths of
 * the available columns. At 80 columns that reserves 18 for the sidebar.
 */
export function sidebarWidth(columns: number): number {
  return Math.max(1, Math.round((columns * 2) / 9));
}
