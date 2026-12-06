import { describe, expect, test } from "bun:test";
import { DARK, LIGHT, THEMES, type Theme } from "./theme";
import { CSS_PREFIX, cssVariables } from "./css";
/** Roles are whatever the theme defines, so this file cannot drift from it. */
const roles = Object.keys(THEMES.dark.color);

function cssMap(theme: Theme): Record<string, string> {
  return cssVariables(theme);
}

describe("css variables", () => {
  test("both modes export every role as one --morse- prefixed variable", () => {
    for (const mode of Object.keys(THEMES)) {
      const variables = cssMap(THEMES[mode as keyof typeof THEMES]);
      expect(Object.keys(variables).sort()).toEqual(
        roles.map((role) => `${CSS_PREFIX}${role}`).sort(),
      );
    }
  });

  test("every value is a valid hex color in both modes", () => {
    for (const mode of Object.keys(THEMES)) {
      for (const value of Object.values(
        cssMap(THEMES[mode as keyof typeof THEMES]),
      )) {
        expect(value).toMatch(/^#[0-9a-f]{6}$/i);
      }
    }
  });

  test("dark and light are different palettes", () => {
    const dark = cssMap(DARK);
    const light = cssMap(LIGHT);
    expect(dark[`${CSS_PREFIX}accent`]).not.toBe(light[`${CSS_PREFIX}accent`]);
    expect(dark[`${CSS_PREFIX}background`]).not.toBe(
      light[`${CSS_PREFIX}background`],
    );
  });

  test("the CSS light background matches the shared white-ash token", () => {
    expect(cssMap(LIGHT)[`${CSS_PREFIX}background`]).toBe(
      LIGHT.color.background.hex,
    );
  });
});
