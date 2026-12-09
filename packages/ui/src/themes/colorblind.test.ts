import { describe, expect, test } from "bun:test";
import {
  contrastRatio,
  DARK,
  LIGHT,
  type Theme,
  type ThemeRole,
} from "../theme/theme";
import {
  COLORBLIND_DARK,
  COLORBLIND_LIGHT,
  COLORBLIND_THEMES,
} from "./colorblind";

const themes: Theme[] = [COLORBLIND_DARK, COLORBLIND_LIGHT];
const roles = Object.keys(DARK.color) as ThemeRole[];
const statusRoles: ThemeRole[] = ["success", "warning", "danger", "info"];

function ratio(theme: Theme, foreground: ThemeRole, background: ThemeRole) {
  return contrastRatio(
    theme.color[foreground].hex,
    theme.color[background].hex,
  );
}

describe("colorblind themes", () => {
  test("both sets satisfy the Theme shape and cover every role", () => {
    expect(COLORBLIND_DARK.mode).toBe("dark");
    expect(COLORBLIND_LIGHT.mode).toBe("light");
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
    expect(COLORBLIND_THEMES.dark).toBe(COLORBLIND_DARK);
    expect(COLORBLIND_THEMES.light).toBe(COLORBLIND_LIGHT);
  });

  test("status roles differ from the default set in the same mode", () => {
    for (const role of statusRoles) {
      expect(COLORBLIND_DARK.color[role].hex).not.toBe(DARK.color[role].hex);
      expect(COLORBLIND_LIGHT.color[role].hex).not.toBe(LIGHT.color[role].hex);
    }
  });

  test("status roles stay distinct from each other within each set", () => {
    for (const theme of themes) {
      const hexes = statusRoles.map((role) => theme.color[role].hex);
      expect(new Set(hexes).size).toBe(hexes.length);
    }
  });

  test("status and essential text clear the default contrast floors", () => {
    for (const theme of themes) {
      for (const role of statusRoles) {
        expect(ratio(theme, role, "background")).toBeGreaterThanOrEqual(4.5);
      }
      expect(ratio(theme, "text", "background")).toBeGreaterThanOrEqual(7);
      expect(ratio(theme, "textMuted", "background")).toBeGreaterThanOrEqual(7);
      expect(
        ratio(theme, "userBubbleText", "userBubbleBg"),
      ).toBeGreaterThanOrEqual(7);
      expect(
        ratio(theme, "selectionText", "selectionBg"),
      ).toBeGreaterThanOrEqual(7);
    }
  });
});
