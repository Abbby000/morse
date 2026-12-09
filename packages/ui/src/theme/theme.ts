/**
 * The one palette every morse interface draws from.
 *
 * Tokens name a role, never a color, so a terminal, a browser, and a phone can
 * map the same role to their own surface. The palette stays inside black, gray,
 * and white plus red, green, and yellow. Contrast is measured in `theme.test`
 * rather than eyeballed.
 */
import { COLORBLIND_THEMES } from "../themes/colorblind";
import { HIGH_CONTRAST_THEMES } from "../themes/high-contrast";

export type ThemeMode = "dark" | "light";

/** The palette family a theme belongs to. Mode picks dark or light inside it. */
export type ThemeSetId = "default" | "high-contrast" | "colorblind";

/** A role's color in two forms, one per renderer. */
export type ThemeColor = {
  /** Truecolor value. Ink and CSS both accept it. */
  readonly hex: string;
  /** xterm 256-color index for raw ANSI output. */
  readonly ansi256: number;
};

export type ThemeRole =
  | "background"
  | "surface"
  | "surfaceRaised"
  | "border"
  | "borderStrong"
  | "text"
  | "textMuted"
  | "textFaint"
  | "accent"
  | "success"
  | "warning"
  | "danger"
  | "info"
  | "userBubbleBg"
  | "userBubbleText"
  | "codeBg"
  | "selectionBg"
  | "selectionText";

export type Theme = {
  readonly mode: ThemeMode;
  readonly color: Readonly<Record<ThemeRole, ThemeColor>>;
};

const darkColors: Record<ThemeRole, ThemeColor> = {
  background: { hex: "#0a0a0a", ansi256: 232 },
  surface: { hex: "#121212", ansi256: 233 },
  surfaceRaised: { hex: "#1b1b1b", ansi256: 234 },
  border: { hex: "#3a3a3a", ansi256: 237 },
  borderStrong: { hex: "#5c5c5c", ansi256: 241 },
  text: { hex: "#f5f5f5", ansi256: 255 },
  textMuted: { hex: "#c8c8c8", ansi256: 251 },
  textFaint: { hex: "#9a9a9a", ansi256: 247 },
  accent: { hex: "#ffffff", ansi256: 231 },
  success: { hex: "#4ac26b", ansi256: 77 },
  warning: { hex: "#e3b341", ansi256: 179 },
  danger: { hex: "#ff6b6b", ansi256: 203 },
  info: { hex: "#c8c8c8", ansi256: 251 },
  userBubbleBg: { hex: "#232323", ansi256: 235 },
  userBubbleText: { hex: "#f5f5f5", ansi256: 255 },
  codeBg: { hex: "#1c1c1c", ansi256: 234 },
  selectionBg: { hex: "#333333", ansi256: 237 },
  selectionText: { hex: "#ffffff", ansi256: 231 },
};

const lightColors: Record<ThemeRole, ThemeColor> = {
  background: { hex: "#f4f3ef", ansi256: 255 },
  surface: { hex: "#f7f7f7", ansi256: 255 },
  surfaceRaised: { hex: "#e9e9e9", ansi256: 254 },
  border: { hex: "#bcbcbc", ansi256: 250 },
  borderStrong: { hex: "#909090", ansi256: 245 },
  text: { hex: "#111111", ansi256: 233 },
  textMuted: { hex: "#444444", ansi256: 238 },
  textFaint: { hex: "#5f5f5f", ansi256: 241 },
  accent: { hex: "#000000", ansi256: 16 },
  success: { hex: "#1a7f37", ansi256: 28 },
  warning: { hex: "#8a6100", ansi256: 94 },
  danger: { hex: "#c62828", ansi256: 124 },
  info: { hex: "#444444", ansi256: 238 },
  userBubbleBg: { hex: "#e4e4e4", ansi256: 254 },
  userBubbleText: { hex: "#111111", ansi256: 233 },
  codeBg: { hex: "#eaeaea", ansi256: 255 },
  selectionBg: { hex: "#d0d0d0", ansi256: 252 },
  selectionText: { hex: "#000000", ansi256: 16 },
};

export const DARK: Theme = Object.freeze({
  mode: "dark" as const,
  color: Object.freeze(darkColors),
});

export const LIGHT: Theme = Object.freeze({
  mode: "light" as const,
  color: Object.freeze(lightColors),
});

export const THEMES: Readonly<Record<ThemeMode, Theme>> = Object.freeze({
  dark: DARK,
  light: LIGHT,
});

export const THEME_MODES: readonly ThemeMode[] = ["dark", "light"];

export const THEME_SET_IDS: readonly ThemeSetId[] = [
  "default",
  "high-contrast",
  "colorblind",
];

/** Every palette family by id. `default` is the set `THEMES` has always named. */
export const THEME_SETS: Readonly<
  Record<ThemeSetId, Readonly<Record<ThemeMode, Theme>>>
> = Object.freeze({
  default: THEMES,
  "high-contrast": HIGH_CONTRAST_THEMES,
  colorblind: COLORBLIND_THEMES,
});

const SYSTEM_HEX = [
  "#000000",
  "#800000",
  "#008000",
  "#808000",
  "#000080",
  "#800080",
  "#008080",
  "#c0c0c0",
  "#808080",
  "#ff0000",
  "#00ff00",
  "#ffff00",
  "#0000ff",
  "#ff00ff",
  "#00ffff",
  "#ffffff",
] as const;

const CUBE_HEX = ["00", "5f", "87", "af", "d7", "ff"] as const;

const LIGHT_BACKGROUND_LUMINANCE = 0.5;

function ansi256Hex(index: number): string | undefined {
  if (!Number.isInteger(index) || index < 0 || index > 255) return undefined;
  if (index < 16) return SYSTEM_HEX[index];
  if (index < 232) {
    const cube = index - 16;
    const r = CUBE_HEX[Math.floor(cube / 36)];
    const g = CUBE_HEX[Math.floor((cube % 36) / 6)];
    const b = CUBE_HEX[cube % 6];
    if (r === undefined || g === undefined || b === undefined) return undefined;
    return `#${r}${g}${b}`;
  }
  const level = (8 + (index - 232) * 10).toString(16).padStart(2, "0");
  return `#${level}${level}${level}`;
}

/**
 * Picks a theme. `auto` reads the terminal's `COLORFGBG` hint, which is the
 * only portable signal a terminal offers about its own background. Everything
 * else defaults to dark. `themeSet` picks the palette family inside the
 * resolved mode. Omitting it keeps the default family, and an unknown set id
 * from untyped input falls back to that family instead of throwing.
 */
export function resolveTheme(
  mode: ThemeMode | "auto" | undefined,
  signals: {
    readonly colorFgBg?: string | undefined;
    readonly themeSet?: ThemeSetId | undefined;
  } = {},
): Theme {
  const themes =
    signals.themeSet !== undefined && isThemeSetId(signals.themeSet)
      ? THEME_SETS[signals.themeSet]
      : THEMES;
  if (mode === "dark" || mode === "light") return themes[mode];
  const background = signals.colorFgBg?.split(";").at(-1)?.trim();
  const index = background === undefined ? NaN : Number(background);
  const hex = ansi256Hex(index);
  if (hex !== undefined && relativeLuminance(hex) >= LIGHT_BACKGROUND_LUMINANCE)
    return themes.light;
  return themes.dark;
}

/** Whether a value is a theme mode, used to validate CLI and env input. */
export function isThemeMode(value: string): value is ThemeMode {
  return value === "dark" || value === "light";
}

/** Whether a value is a theme set id, used to validate CLI and env input. */
export function isThemeSetId(value: string): value is ThemeSetId {
  return (
    value === "default" || value === "high-contrast" || value === "colorblind"
  );
}

function channel(value: number): number {
  const scaled = value / 255;
  return scaled <= 0.04045 ? scaled / 12.92 : ((scaled + 0.055) / 1.055) ** 2.4;
}

/** WCAG relative luminance of a `#rrggbb` color. */
export function relativeLuminance(hex: string): number {
  const match = /^#([0-9a-f]{6})$/i.exec(hex);
  if (match?.[1] === undefined) throw new Error(`not a hex color: ${hex}`);
  const value = match[1];
  const r = channel(Number.parseInt(value.slice(0, 2), 16));
  const g = channel(Number.parseInt(value.slice(2, 4), 16));
  const b = channel(Number.parseInt(value.slice(4, 6), 16));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG contrast ratio between two `#rrggbb` colors, from 1 to 21. */
export function contrastRatio(a: string, b: string): number {
  const first = relativeLuminance(a);
  const second = relativeLuminance(b);
  const light = Math.max(first, second);
  const dark = Math.min(first, second);
  return (light + 0.05) / (dark + 0.05);
}

/** Raw ANSI sequences shared by every text renderer. */
export const ANSI = Object.freeze({
  reset: "\u001b[0m",
  bold: "\u001b[1m",
  dim: "\u001b[2m",
  italic: "\u001b[3m",
  inverse: "\u001b[7m",
});

export function fg256(index: number): string {
  return `\u001b[38;5;${index}m`;
}

export function bg256(index: number): string {
  return `\u001b[48;5;${index}m`;
}

/** Wraps text in a foreground role, or leaves it alone when color is off. */
export function paintRole(
  role: ThemeRole,
  text: string,
  theme: Theme,
  enabled: boolean,
): string {
  if (!enabled) return text;
  return `${fg256(theme.color[role].ansi256)}${text}${ANSI.reset}`;
}
