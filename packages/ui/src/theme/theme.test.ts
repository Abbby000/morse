import { describe, expect, test } from "bun:test";
import {
  bg256,
  contrastRatio,
  DARK,
  isThemeMode,
  LIGHT,
  resolveTheme,
  THEMES,
  THEME_MODES,
  type Theme,
  type ThemeRole,
} from "./theme";

const roles: ThemeRole[] = [
  "background",
  "surface",
  "surfaceRaised",
  "border",
  "borderStrong",
  "text",
  "textMuted",
  "textFaint",
  "accent",
  "success",
  "warning",
  "danger",
  "info",
  "userBubbleBg",
  "userBubbleText",
  "codeBg",
  "selectionBg",
  "selectionText",
];

function ratio(theme: Theme, foreground: ThemeRole, background: ThemeRole) {
  return contrastRatio(
    theme.color[foreground].hex,
    theme.color[background].hex,
  );
}

describe("theme tokens", () => {
  test("both modes define every role exactly once", () => {
    for (const mode of THEME_MODES) {
      expect(Object.keys(THEMES[mode].color).sort()).toEqual([...roles].sort());
    }
  });

  test("every role carries a hex color and a 256-color index", () => {
    for (const mode of THEME_MODES) {
      for (const role of roles) {
        const token = THEMES[mode].color[role];
        expect(token.hex).toMatch(/^#[0-9a-f]{6}$/);
        expect(Number.isInteger(token.ansi256)).toBe(true);
        expect(token.ansi256).toBeGreaterThanOrEqual(16);
        expect(token.ansi256).toBeLessThanOrEqual(255);
      }
    }
  });

  test("essential text clears its contrast floor in both modes", () => {
    for (const theme of [DARK, LIGHT]) {
      expect(ratio(theme, "text", "background")).toBeGreaterThanOrEqual(7);
      expect(ratio(theme, "accent", "background")).toBeGreaterThanOrEqual(7);
      expect(ratio(theme, "textMuted", "background")).toBeGreaterThanOrEqual(7);
      expect(ratio(theme, "textFaint", "background")).toBeGreaterThanOrEqual(
        4.5,
      );
      expect(ratio(theme, "accent", "userBubbleBg")).toBeGreaterThanOrEqual(7);
      expect(ratio(theme, "success", "background")).toBeGreaterThanOrEqual(4.5);
      expect(ratio(theme, "warning", "background")).toBeGreaterThanOrEqual(4.5);
      expect(ratio(theme, "danger", "background")).toBeGreaterThanOrEqual(4.5);
      expect(
        ratio(theme, "userBubbleText", "userBubbleBg"),
      ).toBeGreaterThanOrEqual(7);
      expect(
        ratio(theme, "selectionText", "selectionBg"),
      ).toBeGreaterThanOrEqual(7);
    }
  });

  test("the light background emits white ash from one token", () => {
    expect(LIGHT.color.background.hex).toBe("#f4f3ef");
    expect(LIGHT.color.background.ansi256).toBe(255);
    expect(bg256(LIGHT.color.background.ansi256)).toBe("\u001b[48;5;255m");
  });

  test("the palette stays inside neutral, red, yellow, and green", () => {
    for (const theme of [DARK, LIGHT]) {
      for (const role of roles) {
        const { hex } = theme.color[role];
        const [r, g, b] = [1, 3, 5].map((start) =>
          Number.parseInt(hex.slice(start, start + 2), 16),
        ) as [number, number, number];
        const max = Math.max(r, g, b);
        const min = Math.min(r, g, b);
        if (max - min <= 12) continue;
        const hue =
          max === r
            ? ((g - b) / (max - min)) * 60 + (g < b ? 360 : 0)
            : max === g
              ? ((b - r) / (max - min)) * 60 + 120
              : ((r - g) / (max - min)) * 60 + 240;
        const allowed =
          hue >= 330 ||
          hue <= 20 ||
          (hue >= 35 && hue <= 65) ||
          (hue >= 90 && hue <= 165);
        expect({ role, hue, allowed }).toMatchObject({ allowed: true });
      }
    }
  });
});

describe("theme resolution", () => {
  test("an explicit mode wins over every signal", () => {
    expect(resolveTheme("light", { colorFgBg: "0;15" })).toBe(LIGHT);
    expect(resolveTheme("dark", { colorFgBg: "0;15" })).toBe(DARK);
  });

  test("auto reads the terminal background hint", () => {
    expect(resolveTheme("auto", { colorFgBg: "15;0" })).toBe(DARK);
    expect(resolveTheme("auto", { colorFgBg: "0;15" })).toBe(LIGHT);
    expect(resolveTheme("auto", { colorFgBg: "0;7" })).toBe(LIGHT);
  });

  test("auto judges 256-color backgrounds by color value", () => {
    expect(resolveTheme("auto", { colorFgBg: "0;233" })).toBe(DARK);
    expect(resolveTheme("auto", { colorFgBg: "0;236" })).toBe(DARK);
    expect(resolveTheme("auto", { colorFgBg: "0;255" })).toBe(LIGHT);
    expect(resolveTheme("auto", { colorFgBg: "0;231" })).toBe(LIGHT);
  });

  test("auto without a usable hint defaults to dark", () => {
    expect(resolveTheme(undefined)).toBe(DARK);
    expect(resolveTheme("auto", { colorFgBg: "nonsense" })).toBe(DARK);
    expect(resolveTheme("auto", { colorFgBg: "" })).toBe(DARK);
  });

  test("only dark and light are accepted as modes", () => {
    expect(isThemeMode("dark")).toBe(true);
    expect(isThemeMode("light")).toBe(true);
    expect(isThemeMode("auto")).toBe(false);
  });
});
