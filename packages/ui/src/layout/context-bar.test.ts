import { describe, expect, test } from "bun:test";
import {
  blendContextColor,
  contextBarColor,
  contextBarHoverText,
  contextBarLabel,
  contextBarWidth,
  defaultContextBreakpoints,
  fmtContextTokens,
  fmtPct5,
  usagePercentage,
} from "./context-bar";
import { DARK } from "../theme/theme";

describe("context bar (grok context_bar.rs)", () => {
  test("fmtContextTokens matches the grok ladder", () => {
    expect(fmtContextTokens(0)).toBe("0");
    expect(fmtContextTokens(999)).toBe("999");
    expect(fmtContextTokens(1234)).toBe("1.2K");
    expect(fmtContextTokens(9999)).toBe("10.0K");
    expect(fmtContextTokens(12345)).toBe("12K");
    expect(fmtContextTokens(999999)).toBe("999K");
    expect(fmtContextTokens(1234567)).toBe("1.2M");
    expect(fmtContextTokens(12345678)).toBe("12M");
  });

  test("fmtPct5 keeps a five character field", () => {
    expect(fmtPct5(0)).toBe("0.00%");
    expect(fmtPct5(5.12)).toBe("5.12%");
    expect(fmtPct5(20.1)).toBe("20.1%");
    expect(fmtPct5(99.9)).toBe("99.9%");
    expect(fmtPct5(100)).toBe("MAX %");
    expect(fmtPct5(120)).toBe("MAX %");
    for (const pct of [0, 5.12, 20.1, 99.9, 100]) {
      expect(fmtPct5(pct)).toHaveLength(5);
    }
  });

  test("usagePercentage is a plain ratio, zero without a window", () => {
    expect(usagePercentage(50, 200)).toBe(25);
    expect(usagePercentage(200, 200)).toBe(100);
    expect(usagePercentage(10, 0)).toBe(0);
  });

  test("the label is used over total, padded to the hover minimum", () => {
    expect(contextBarLabel(8500, 1000000)).toBe("8.5K / 1.0M");
    expect(contextBarLabel(0, 9)).toBe("0 / 9 ");
    expect(contextBarLabel(10, 0)).toBeNull();
    expect(contextBarWidth(0, 9)).toBe(6);
    expect(contextBarWidth(8500, 1000000)).toBe(11);
  });

  test("the hover form swaps tokens for the bar at the same width", () => {
    const hover = contextBarHoverText(8500, 1000000);
    expect(hover).not.toBeNull();
    expect(hover).toHaveLength(11);
    expect(hover?.endsWith("0.85%")).toBe(true);
    expect(contextBarHoverText(10, 0)).toBeNull();
    expect(contextBarHoverText(1000000, 1000000)?.endsWith("MAX %")).toBe(true);
  });

  test("breakpoints start at text and end at danger", () => {
    const points = defaultContextBreakpoints(DARK);
    expect(points.map((p) => p.pct)).toEqual([0, 50, 65, 75, 85, 95]);
    expect(points[0]?.hex).toBe(DARK.color.text.hex);
    expect(points[points.length - 1]?.hex).toBe(DARK.color.danger.hex);
  });

  test("blending holds the ends and lerps between", () => {
    const points = [
      { pct: 0, hex: "#000000" },
      { pct: 100, hex: "#ffffff" },
    ];
    expect(blendContextColor(0, points)).toBe("#000000");
    expect(blendContextColor(50, points)).toBe("#808080");
    expect(blendContextColor(100, points)).toBe("#ffffff");
    expect(blendContextColor(140, points)).toBe("#ffffff");
  });

  test("the theme color stays put inside a flat band and warns late", () => {
    expect(contextBarColor(55, DARK)).toBe(DARK.color.accent.hex);
    expect(contextBarColor(80, DARK)).toBe(DARK.color.warning.hex);
    expect(contextBarColor(99, DARK)).toBe(DARK.color.danger.hex);
  });
});
