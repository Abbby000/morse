/**
 * A progress bar in whole cells with an eighth-block partial cell.
 * Copied from grok-build `crates/codegen/xai-grok-pager/src/views/progress_bar.rs`.
 *
 * Pure functions only. The caller picks colors per cell kind. Filled cells
 * draw the block glyph, the partial cell draws the matching eighth glyph,
 * and empty cells draw a space on the bar background.
 */

/** Left eighth blocks for remainders 1 through 7. Remainder 8 is the full block. */
export const PROGRESS_PARTIALS = ["▏", "▎", "▍", "▌", "▋", "▊", "▉"] as const;

export const PROGRESS_FULL = "█";

export type ProgressCellKind = "fill" | "partial" | "empty";

export type ProgressCell = {
  readonly kind: ProgressCellKind;
  readonly text: string;
};

/**
 * Cells for a bar of `width` columns at `value` (0 to 1, clamped).
 * Fill rounds to whole eighths over `width * 8`, exactly as grok.
 */
export function progressBarCells(width: number, value: number): ProgressCell[] {
  const columns = Math.max(0, Math.floor(width));
  if (columns === 0) return [];
  const clamped = Math.max(0, Math.min(1, value));
  const eighths = Math.round(clamped * columns * 8);
  const full = Math.floor(eighths / 8);
  const remainder = eighths % 8;
  const cells: ProgressCell[] = [];
  for (let i = 0; i < full && i < columns; i += 1) {
    cells.push({ kind: "fill", text: PROGRESS_FULL });
  }
  if (remainder > 0 && cells.length < columns) {
    cells.push({
      kind: "partial",
      text: PROGRESS_PARTIALS[remainder - 1] ?? PROGRESS_FULL,
    });
  }
  while (cells.length < columns) {
    cells.push({ kind: "empty", text: " " });
  }
  return cells;
}

/** The bar as one string. Empty cells are spaces. */
export function progressBarText(width: number, value: number): string {
  return progressBarCells(width, value)
    .map((cell) => cell.text)
    .join("");
}
