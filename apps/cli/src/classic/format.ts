import {
  ANSI,
  fg256,
  formatTokens,
  resolveTheme,
  summarizeToolArgs,
  toolResultLines,
  truncate,
  type Theme,
  type ThemeMode,
  type ThemeRole,
} from "@morse/ui";
import { colorEnabled, style } from "./session";
import { themeFromEnv } from "../tui/env";

/** The classic renderer's theme. `--theme` and `MORSE_THEME` both reach it. */
let theme: Theme = resolveTheme(themeFromEnv(), {
  colorFgBg: process.env["COLORFGBG"],
});

export function setTheme(mode: ThemeMode | "auto"): void {
  theme = resolveTheme(mode, { colorFgBg: process.env["COLORFGBG"] });
}

export function currentTheme(): Theme {
  return theme;
}

function role(name: ThemeRole, text: string): string {
  return colorEnabled
    ? `${fg256(theme.color[name].ansi256)}${text}${ANSI.reset}`
    : text;
}

export function paint(text: string, code: string): string {
  return colorEnabled ? `${code}${text}${ANSI.reset}` : text;
}

export function dim(text: string): string {
  return paint(text, ANSI.dim);
}

export function bold(text: string): string {
  return paint(text, ANSI.bold);
}

export function accent(text: string): string {
  return role("accent", text);
}

export function success(text: string): string {
  return role("success", text);
}

export function failure(text: string): string {
  return role("danger", text);
}

export function terminalWidth(): number {
  return process.stdout.columns ?? 80;
}

export { formatTokens, truncate };
export { summarizeToolArgs as toolSummary };
export { toolResultLines as resultLines };

/**
 * Copies the current implementations into the stable slot the renderer reads.
 * A reloaded module runs this again, so the renderer picks up the new code
 * without the renderer itself being reloaded.
 */
export function installStyle(): void {
  Object.assign(style, {
    paint,
    dim,
    bold,
    accent,
    success,
    failure,
    terminalWidth,
    truncate,
    toolSummary: summarizeToolArgs,
    resultLines: toolResultLines,
    formatTokens,
  });
}

installStyle();
