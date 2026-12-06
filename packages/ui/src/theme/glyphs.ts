/**
 * Every glyph the interfaces draw, in one list.
 *
 * The list is the font gate's input and the doctor's checklist, so a new glyph
 * cannot ship without a coverage check. Glyphs stay single code points with a
 * narrow, text-presentation width; emoji-presentation characters are excluded
 * because a terminal may draw them two cells wide and break the layout.
 */

export type GlyphSpec = {
  readonly glyph: string;
  readonly code: number;
  readonly usage: string;
};

/**
 * The spinner. Animated by the terminal renderer. Every frame is present in
 * the bundled Geist Mono font, so a frame never renders as a tofu box.
 */
export const SPINNER_FRAMES = ["*", "◊", "◌", "╱", "╲"] as const;

export type SpinnerFrame = (typeof SPINNER_FRAMES)[number];

export const GLYPH = Object.freeze({
  /** Composer prompt arrow. */
  prompt: "›",
  /** A call that finished well. */
  done: "•",
  /** A call that failed or was denied. */
  failed: "×",
  /** A call that is running, and a selected choice. */
  active: "»",
  /** An unselected choice. */
  idle: "○",
  /** The only border the interfaces draw, top and bottom. */
  rule: "─",
  /** The user bubble's left bar. */
  block: "█",
  /** Expanded tool call heading marker. */
  toolDot: "●",
  /** The left rail drawn beside every row of a tool entry. */
  entryRail: "┃",
  /** Verb group header prefix. Grok draws a dotted diamond; Geist only carries this lozenge. */
  groupDiamond: "◊",
  /** A quiet inline separator. */
  separator: "·",
  /** An unordered list marker, grok pretty mode. */
  bullet: "•",
  /** A blockquote bar, grok pretty mode replaces `>` with this. */
  quoteBar: "│",
  /** A truncated tail. */
  ellipsis: "…",
  /** The turn token count arrow. Grok draws `⇣` and falls back to this on legacy consoles. */
  tokenArrow: "↓",
} as const);

export const GLYPHS: readonly GlyphSpec[] = Object.freeze([
  ...SPINNER_FRAMES.map((glyph): GlyphSpec => ({
    glyph,
    code: glyph.codePointAt(0) ?? 0,
    usage: "spinner",
  })),
  { glyph: GLYPH.prompt, code: 0x203a, usage: "composer prompt" },
  { glyph: GLYPH.done, code: 0x2022, usage: "call succeeded" },
  { glyph: GLYPH.failed, code: 0xd7, usage: "call failed" },
  { glyph: GLYPH.active, code: 0xbb, usage: "call running, choice selected" },
  { glyph: GLYPH.idle, code: 0x25cb, usage: "choice unselected" },
  { glyph: GLYPH.rule, code: 0x2500, usage: "top and bottom rules" },
  { glyph: GLYPH.block, code: 0x2588, usage: "user bubble bar" },
  { glyph: GLYPH.toolDot, code: 0x25cf, usage: "tool call heading marker" },
  { glyph: GLYPH.entryRail, code: 0x2503, usage: "tool entry rail" },
  { glyph: GLYPH.groupDiamond, code: 0x25ca, usage: "verb group header" },
  { glyph: GLYPH.separator, code: 0x00b7, usage: "inline separator" },
  { glyph: GLYPH.bullet, code: 0x2022, usage: "list bullet" },
  { glyph: GLYPH.quoteBar, code: 0x2502, usage: "blockquote bar" },
  { glyph: GLYPH.ellipsis, code: 0x2026, usage: "truncation" },
  { glyph: GLYPH.tokenArrow, code: 0x2193, usage: "turn token arrow" },
  { glyph: "▏", code: 0x258f, usage: "progress bar eighth 1" },
  { glyph: "▎", code: 0x258e, usage: "progress bar eighth 2" },
  { glyph: "▍", code: 0x258d, usage: "progress bar eighth 3" },
  { glyph: "▌", code: 0x258c, usage: "progress bar eighth 4" },
  { glyph: "▋", code: 0x258b, usage: "progress bar eighth 5" },
  { glyph: "▊", code: 0x258a, usage: "progress bar eighth 6" },
  { glyph: "▉", code: 0x2589, usage: "progress bar eighth 7" },
  { glyph: "┌", code: 0x250c, usage: "table border" },
  { glyph: "┐", code: 0x2510, usage: "table border" },
  { glyph: "└", code: 0x2514, usage: "table border" },
  { glyph: "┘", code: 0x2518, usage: "table border" },
  { glyph: "┬", code: 0x252c, usage: "table border" },
  { glyph: "┴", code: 0x2534, usage: "table border" },
  { glyph: "├", code: 0x251c, usage: "table border" },
  { glyph: "┤", code: 0x2524, usage: "table border" },
  { glyph: "┼", code: 0x253c, usage: "table border" },
  { glyph: "│", code: 0x2502, usage: "table border" },
  { glyph: "○", code: 0x25cb, usage: "todo pending" },
  { glyph: "▶", code: 0x25b6, usage: "todo in progress" },
  { glyph: "√", code: 0x221a, usage: "todo completed" },
  { glyph: "×", code: 0x00d7, usage: "todo cancelled" },
  { glyph: "▲", code: 0x25b2, usage: "timeline chevron up" },
  { glyph: "▼", code: 0x25bc, usage: "timeline chevron down" },
  { glyph: "━", code: 0x2501, usage: "timeline active tick" },
  { glyph: "╗", code: 0x2557, usage: "header wordmark" },
  { glyph: "╔", code: 0x2554, usage: "header wordmark" },
  { glyph: "║", code: 0x2551, usage: "header wordmark" },
  { glyph: "╚", code: 0x255a, usage: "header wordmark" },
  { glyph: "╝", code: 0x255d, usage: "header wordmark" },
  { glyph: "═", code: 0x2550, usage: "header wordmark" },
]);

/**
 * East Asian Wide and Fullwidth ranges, plus the emoji blocks. A code point in
 * these ranges may occupy two cells, so it cannot be part of a fixed layout.
 */
function isWideCodePoint(code: number): boolean {
  return (
    (code >= 0x1100 && code <= 0x115f) ||
    (code >= 0x2e80 && code <= 0xa4cf) ||
    (code >= 0xac00 && code <= 0xd7a3) ||
    (code >= 0xf900 && code <= 0xfaff) ||
    (code >= 0xfe30 && code <= 0xfe6f) ||
    (code >= 0xff00 && code <= 0xff60) ||
    (code >= 0xffe0 && code <= 0xffe6) ||
    (code >= 0x1f300 && code <= 0x1faff) ||
    (code >= 0x20000 && code <= 0x3fffd)
  );
}

/**
 * Code points that default to emoji presentation inside the narrow-looking
 * symbol blocks. A terminal may draw these two cells wide.
 */
const DEFAULT_EMOJI = new Set([
  0x231a, 0x231b, 0x23e9, 0x23ea, 0x23eb, 0x23ec, 0x23f0, 0x23f3, 0x25fd,
  0x25fe, 0x2614, 0x2615, 0x2648, 0x2649, 0x264a, 0x264b, 0x264c, 0x264d,
  0x264e, 0x264f, 0x2650, 0x2651, 0x2652, 0x2653, 0x267f, 0x2693, 0x26a1,
  0x26aa, 0x26ab, 0x26bd, 0x26be, 0x26c4, 0x26c5, 0x26ce, 0x26d4, 0x26ea,
  0x26f2, 0x26f3, 0x26f5, 0x26fa, 0x26fd, 0x2705, 0x270a, 0x270b, 0x2728,
  0x274c, 0x274e, 0x2753, 0x2754, 0x2755, 0x2757, 0x2795, 0x2796, 0x2797,
  0x27b0, 0x27bf, 0x2b1b, 0x2b1c, 0x2b50, 0x2b55,
]);

const COMBINING_MARKS: readonly (readonly [number, number])[] = [
  [0x0300, 0x036f],
  [0x1ab0, 0x1aff],
  [0x1dc0, 0x1dff],
  [0x20d0, 0x20ff],
  [0xfe20, 0xfe2f],
];

function isCombiningMark(code: number): boolean {
  return COMBINING_MARKS.some(([start, end]) => code >= start && code <= end);
}

/** Cells a glyph occupies. Combining marks draw on the base and cost none. */
export function glyphWidth(glyph: string): number {
  let width = 0;
  for (const char of glyph) {
    const code = char.codePointAt(0) ?? 0;
    if (isCombiningMark(code)) continue;
    width += isWideCodePoint(code) || DEFAULT_EMOJI.has(code) ? 2 : 1;
  }
  return width;
}

/**
 * Whether a glyph is safe to draw as one cell. Exported so the gate and the
 * tests share one rule instead of repeating it.
 */
export function isSingleCellGlyph(glyph: string): boolean {
  const points = [...glyph];
  if (points.length === 0) return false;
  for (const point of points) {
    const code = point.codePointAt(0);
    if (code === 0xfe0e || code === 0xfe0f) return false;
  }
  return glyphWidth(glyph) === 1;
}
