import type { Theme, ThemeColor, ThemeMode, ThemeRole } from "../theme/theme";

/**
 * Color-vision-friendly token sets in the existing Theme shape.
 *
 * Neutral roles match the default palettes. Status roles use the
 * Okabe-Ito palette so success, warning, danger, and info stay apart
 * without leaning on a red against green pairing. Glyphs and labels
 * still carry meaning where a host can show them.
 */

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
  success: { hex: "#009e73", ansi256: 35 },
  warning: { hex: "#e69f00", ansi256: 178 },
  danger: { hex: "#d55e00", ansi256: 166 },
  info: { hex: "#56b4e9", ansi256: 74 },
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
  success: { hex: "#006a4f", ansi256: 23 },
  warning: { hex: "#8c5a00", ansi256: 94 },
  danger: { hex: "#b34700", ansi256: 130 },
  info: { hex: "#0072b2", ansi256: 25 },
  userBubbleBg: { hex: "#e4e4e4", ansi256: 254 },
  userBubbleText: { hex: "#111111", ansi256: 233 },
  codeBg: { hex: "#eaeaea", ansi256: 255 },
  selectionBg: { hex: "#d0d0d0", ansi256: 252 },
  selectionText: { hex: "#000000", ansi256: 16 },
};

export const COLORBLIND_DARK: Theme = Object.freeze({
  mode: "dark" as const,
  color: Object.freeze(darkColors),
});

export const COLORBLIND_LIGHT: Theme = Object.freeze({
  mode: "light" as const,
  color: Object.freeze(lightColors),
});

export const COLORBLIND_THEMES: Readonly<Record<ThemeMode, Theme>> =
  Object.freeze({
    dark: COLORBLIND_DARK,
    light: COLORBLIND_LIGHT,
  });
