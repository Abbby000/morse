import { describe, expect, test } from "bun:test";
import { computeRail, railWidth, tickText } from "./timeline";

describe("timeline rail geometry", () => {
  test("hidden below two turns or sixty columns", () => {
    expect(railWidth(true, 80, 1)).toBe(0);
    expect(railWidth(true, 59, 5)).toBe(0);
    expect(railWidth(false, 80, 5)).toBe(0);
    expect(railWidth(true, 60, 2)).toBe(2);
  });

  test("all turns fit when rows allow, centered with chevrons", () => {
    const rail = computeRail(20, 5, { active: 2, atBottom: true });
    expect(rail).not.toBeNull();
    expect(rail?.start).toBe(0);
    expect(rail?.end).toBe(5);
    // 7 rows centered in 20: top starts at 6.
    expect(rail?.upY).toBe(6);
    expect(rail?.ticksY).toBe(7);
    expect(rail?.downY).toBe(12);
  });

  test("no room for chevrons plus a tick means no rail", () => {
    expect(computeRail(2, 5, { atBottom: true })).toBeNull();
    expect(computeRail(20, 1, { atBottom: true })).toBeNull();
  });

  test("the window slides to keep the active turn visible", () => {
    const rail = computeRail(12, 30, { active: 15, atBottom: false });
    // 10 tick rows, centered on 15.
    expect(rail?.start).toBe(10);
    expect(rail?.end).toBe(20);
  });

  test("at the bottom the window pins to the tail", () => {
    const rail = computeRail(12, 30, { active: 29, atBottom: true });
    expect(rail?.start).toBe(20);
    expect(rail?.end).toBe(30);
    const noActive = computeRail(12, 30, { atBottom: true });
    expect(noActive?.start).toBe(20);
  });

  test("tick glyphs mark the active turn heavy", () => {
    expect(tickText(true)).toBe("━━");
    expect(tickText(false)).toBe(" ─");
  });
});
