import type { Theme, ThemeColor, ThemeMode, ThemeRole } from "../theme/theme";

/**
 * High-contrast token sets in the existing Theme shape.
 *
 * Surface separation comes from borders, because background and surface
 * share one extreme value in each mode. Every text and status role clears
 * a contrast ratio of 7 against the background it sits on.
 */

const darkColors: Record<ThemeRole, ThemeColor> = {
  background: { hex: "#000000", ansi256: 16 },
  surface: { hex: "#000000", ansi256: 16 },
  surfaceRaised: { hex: "#1c1c1c", ansi256: 234 },
  border: { hex: "#bcbcbc", ansi256: 250 },
  borderStrong: { hex: "#ffffff", ansi256: 231 },
  text: { hex: "#ffffff", ansi256: 231 },
  textMuted: { hex: "#eeeeee", ansi256: 255 },
  textFaint: { hex: "#dadada", ansi256: 253 },
  accent: { hex: "#ffffff", ansi256: 231 },
  success: { hex: "#00ff00", ansi256: 46 },
  warning: { hex: "#ffff00", ansi256: 226 },
  danger: { hex: "#ff8787", ansi256: 210 },
  info: { hex: "#00ffff", ansi256: 51 },
  userBubbleBg: { hex: "#262626", ansi256: 235 },
  userBubbleText: { hex: "#ffffff", ansi256: 231 },
  codeBg: { hex: "#000000", ansi256: 16 },
  selectionBg: { hex: "#ffffff", ansi256: 231 },
  selectionText: { hex: "#000000", ansi256: 16 },
};

const lightColors: Record<ThemeRole, ThemeColor> = {
  background: { hex: "#ffffff", ansi256: 231 },
  surface: { hex: "#ffffff", ansi256: 231 },
  surfaceRaised: { hex: "#eeeeee", ansi256: 255 },
  border: { hex: "#585858", ansi256: 240 },
  borderStrong: { hex: "#000000", ansi256: 16 },
  text: { hex: "#000000", ansi256: 16 },
  textMuted: { hex: "#1c1c1c", ansi256: 234 },
  textFaint: { hex: "#303030", ansi256: 236 },
  accent: { hex: "#000000", ansi256: 16 },
  success: { hex: "#005f00", ansi256: 22 },
  warning: { hex: "#5f3f00", ansi256: 58 },
  danger: { hex: "#af0000", ansi256: 124 },
  info: { hex: "#005f5f", ansi256: 23 },
  userBubbleBg: { hex: "#eeeeee", ansi256: 255 },
  userBubbleText: { hex: "#000000", ansi256: 16 },
  codeBg: { hex: "#ffffff", ansi256: 231 },
  selectionBg: { hex: "#000000", ansi256: 16 },
  selectionText: { hex: "#ffffff", ansi256: 231 },
};

export const HIGH_CONTRAST_DARK: Theme = Object.freeze({
  mode: "dark" as const,
  color: Object.freeze(darkColors),
});

export const HIGH_CONTRAST_LIGHT: Theme = Object.freeze({
  mode: "light" as const,
  color: Object.freeze(lightColors),
});

export const HIGH_CONTRAST_THEMES: Readonly<Record<ThemeMode, Theme>> =
  Object.freeze({
    dark: HIGH_CONTRAST_DARK,
    light: HIGH_CONTRAST_LIGHT,
  });
