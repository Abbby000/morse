import { describe, expect, test } from "bun:test";
import { ANSI, THEME, ansiRole } from "./theme";
import type { ThemeRole } from "./theme";

const roles: ThemeRole[] = [
  "accent",
  "success",
  "warning",
  "error",
  "muted",
  "border",
  "surface",
];

describe("theme tokens", () => {
  test("every role carries a named Ink color and an ANSI code", () => {
    expect(Object.keys(THEME).sort()).toEqual([...roles].sort());
    for (const role of roles) {
      const token = THEME[role];
      expect(token.ink).toMatch(/^(black|red|green|yellow|cyan|white)$/);
      expect(token.ansi.startsWith("\u001b[")).toBe(true);
    }
  });

  test("an enabled role wraps text and resets the terminal", () => {
    expect(ansiRole("accent", "morse", true)).toBe(
      `${THEME.accent.ansi}morse${ANSI.reset}`,
    );
  });

  test("a disabled role leaves text untouched", () => {
    expect(ansiRole("error", "boom", false)).toBe("boom");
  });
});
