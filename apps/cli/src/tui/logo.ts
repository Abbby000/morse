/**
 * The monolith mark: two thick dashes joined into a capital M, set on the
 * long stroke of a morse dash. The dot is deliberately absent — the mass is
 * the message.
 */
export const LOGO = [
  "▀▀▀   ▀▀▀",
  "███   ███",
  "█████████",
  "██ ███ ██",
] as const;

/** Only the pane's width can force a fallback; the mark keeps all four rows. */
export const COMPACT_LOGO = "██  ██";

function fitsFullLogo(columns: number): boolean {
  return columns >= (LOGO[0]?.length ?? 0) + 2;
}

/** Rows to render in the header. */
export function logoRows(columns: number, _rows: number): readonly string[] {
  return fitsFullLogo(columns) ? LOGO : [COMPACT_LOGO];
}

export function usesFullLogo(columns: number, _rows: number): boolean {
  return fitsFullLogo(columns);
}

/**
 * Rows occupied by header (mark and hint), composer, status bar and the bottom
 * padding. The transcript gets everything above this allowance.
 */
export function headerChromeRows(columns: number, rows: number): number {
  return usesFullLogo(columns, rows) ? 10 : 7;
}
