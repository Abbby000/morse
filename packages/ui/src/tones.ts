import type { Theme, ThemeRole } from "./theme";

/**
 * A semantic tone. Renderers map it to a theme role, so a browser can turn the
 * same tone into a CSS variable and a terminal into an ANSI color.
 */
export type Tone =
  | "text"
  | "muted"
  | "faint"
  | "accent"
  | "success"
  | "warning"
  | "danger"
  | "info"
  | "code"
  | "selection";

export const TONE_ROLE: Readonly<Record<Tone, ThemeRole>> = Object.freeze({
  text: "text",
  muted: "textMuted",
  faint: "textFaint",
  accent: "accent",
  success: "success",
  warning: "warning",
  danger: "danger",
  info: "info",
  code: "warning",
  selection: "selectionText",
});

export function toneRole(tone: Tone | undefined): ThemeRole {
  return tone === undefined ? "text" : TONE_ROLE[tone];
}

/** The theme color a tone resolves to. */
export function toneColor(tone: Tone | undefined, theme: Theme) {
  return theme.color[toneRole(tone)];
}

/** A run of text with one style. The shared unit every renderer consumes. */
export type Span = {
  readonly text: string;
  readonly tone?: Tone;
  readonly bold?: boolean;
  readonly dim?: boolean;
  readonly italic?: boolean;
  readonly strikethrough?: boolean;
  /** Inline link target. Renderers that can show links style `text`; others show it plainly. */
  readonly href?: string;
  /** Inline link title. */
  readonly title?: string;
  /** Image span: `text` is alt text, `href` is the source. */
  readonly image?: boolean;
};

export type Line = readonly Span[];

export function lineText(line: Line): string {
  return line.map((span) => span.text).join("");
}

/** Plain text as a single span. */
export function plain(text: string, tone?: Tone): Span {
  return tone === undefined ? { text } : { text, tone };
}
