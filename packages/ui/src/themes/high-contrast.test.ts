import { describe, expect, test } from "bun:test";
import {
  contrastRatio,
  DARK,
  LIGHT,
  type Theme,
  type ThemeRole,
} from "../theme/theme";
import {
  HIGH_CONTRAST_DARK,
  HIGH_CONTRAST_LIGHT,
  HIGH_CONTRAST_THEMES,
} from "./high-contrast";

const themes: Theme[] = [HIGH_CONTRAST_DARK, HIGH_CONTRAST_LIGHT];
const roles = Object.keys(DARK.color) as ThemeRole[];

function ratio(theme: Theme, foreground: ThemeRole, background: ThemeRole) {
  return contrastRatio(
    theme.color[foreground].hex,
    theme.color[background].hex,
  );
}

describe("high-contrast themes", () => {
  test("both sets satisfy the Theme shape and cover every role", () => {
    expect(HIGH_CONTRAST_DARK.mode).toBe("dark");
    expect(HIGH_CONTRAST_LIGHT.mode).toBe("light");
    for (const theme of themes) {
      expect(Object.keys(theme.color).sort()).toEqual([...roles].sort());
      for (const role of roles) {
        const token = theme.color[role];
        expect(token.hex).toMatch(/^#[0-9a-f]{6}$/);
        expect(Number.isInteger(token.ansi256)).toBe(true);
        expect(token.ansi256).toBeGreaterThanOrEqual(16);
        expect(token.ansi256).toBeLessThanOrEqual(255);
      }
    }
    expect(HIGH_CONTRAST_THEMES.dark).toBe(HIGH_CONTRAST_DARK);
    expect(HIGH_CONTRAST_THEMES.light).toBe(HIGH_CONTRAST_LIGHT);
  });

  test("every text and status role clears a contrast ratio of 7", () => {
    for (const theme of themes) {
      expect(ratio(theme, "text", "background")).toBeGreaterThanOrEqual(7);
      expect(ratio(theme, "textMuted", "background")).toBeGreaterThanOrEqual(7);
      expect(ratio(theme, "textFaint", "background")).toBeGreaterThanOrEqual(7);
      expect(ratio(theme, "accent", "background")).toBeGreaterThanOrEqual(7);
      expect(ratio(theme, "success", "background")).toBeGreaterThanOrEqual(7);
      expect(ratio(theme, "warning", "background")).toBeGreaterThanOrEqual(7);
      expect(ratio(theme, "danger", "background")).toBeGreaterThanOrEqual(7);
      expect(ratio(theme, "info", "background")).toBeGreaterThanOrEqual(7);
      expect(ratio(theme, "warning", "codeBg")).toBeGreaterThanOrEqual(7);
      expect(
        ratio(theme, "userBubbleText", "userBubbleBg"),
      ).toBeGreaterThanOrEqual(7);
      expect(
        ratio(theme, "selectionText", "selectionBg"),
      ).toBeGreaterThanOrEqual(7);
    }
  });

  test("each set differs from the default set in its mode", () => {
    expect(HIGH_CONTRAST_DARK.color.background.hex).not.toBe(
      DARK.color.background.hex,
    );
    expect(HIGH_CONTRAST_DARK.color.text.hex).not.toBe(DARK.color.text.hex);
    expect(HIGH_CONTRAST_LIGHT.color.background.hex).not.toBe(
      LIGHT.color.background.hex,
    );
    expect(HIGH_CONTRAST_LIGHT.color.text.hex).not.toBe(LIGHT.color.text.hex);
  });
});
