import { describe, expect, test } from "bun:test";
import { GLYPH } from "@morse/ui/glyphs";
import { driveTui } from "./test-harness/verify-tui";

describe("shell layout alignment", () => {
  test("left-side content shares the composer's left padding", async () => {
    const driver = await driveTui({ columns: 80, rows: 24 });
    try {
      const screen = driver.screenModel();
      const lines = screen.lines();
      const composerRow = lines.findIndex((line) =>
        line.includes(GLYPH.prompt),
      );
      expect(composerRow).toBeGreaterThan(-1);
      const composerColumn = lines[composerRow]?.indexOf(GLYPH.prompt) ?? -1;
      expect(composerColumn).toBeGreaterThan(0);

      expect(screen.cell(composerRow - 1, composerColumn)).toBe(GLYPH.rule);
      expect(screen.cell(composerRow + 1, composerColumn)).toBe(GLYPH.rule);

      const hintRow = lines.findIndex((line) => line.includes("enter:send"));
      expect(hintRow).toBeGreaterThan(-1);
      expect(lines[hintRow]?.slice(0, composerColumn).trim()).toBe("");
      expect(lines[hintRow]?.[composerColumn]).not.toBe(" ");

      const statusRow = lines.length - 1;
      expect(lines[statusRow]?.slice(0, composerColumn).trim()).toBe("");
      expect(lines[statusRow]?.[composerColumn]).not.toBe(" ");
    } finally {
      await driver.stop();
    }
  });

  test("the composer and status bar lift off the terminal bottom together", async () => {
    const driver = await driveTui({ columns: 80, rows: 24 });
    try {
      const screen = driver.screenModel();
      const lines = screen.lines();
      const composerRule = lines.findIndex((line) => line.includes(GLYPH.rule));
      expect(composerRule).toBeGreaterThan(-1);
      expect(lines[composerRule + 1]?.includes(GLYPH.prompt)).toBe(true);
      const statusRow = lines.length - 1;
      expect(statusRow).toBe(composerRule + 3);
      expect(lines[statusRow]?.includes("C:/demo")).toBe(true);
      expect(screen.cell(23, 2)).toBe(" ");
      expect(screen.cell(23, 20)).toBe(" ");
    } finally {
      await driver.stop();
    }
  });
});
