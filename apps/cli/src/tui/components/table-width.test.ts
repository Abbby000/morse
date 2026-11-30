import { expect, test } from "bun:test";
import stringWidth from "string-width";
import { GLYPH } from "@morse/ui/glyphs";
import { clipCell, fitColumnWidths } from "./table-width";

function width(cells: readonly { readonly text: string }[]): number {
  return cells.reduce((sum, cell) => sum + cell.text.length, 0);
}

test("column widths shrink to fit the available terminal width", () => {
  const widths = fitColumnWidths([30, 30, 30], 24);
  expect(
    widths.reduce((sum, w) => sum + w, 0) + 3 * (widths.length - 1),
  ).toBeLessThanOrEqual(24);
  expect(widths.every((w) => w >= 1)).toBe(true);
});

test("narrow tables keep their natural widths", () => {
  expect(fitColumnWidths([4, 6], 40)).toEqual([4, 6]);
});

test("a cell longer than its column is clipped with one ellipsis", () => {
  const clipped = clipCell([{ text: "abcdefgh" }], 4);
  expect(width(clipped)).toBe(4);
  expect(clipped.at(-1)?.text).toBe("…");
});

test("a cell that fits is returned without an ellipsis", () => {
  const cell = [{ text: "abc" }];
  expect(clipCell(cell, 4)).toEqual(cell);
});

test("clipping respects terminal width, not UTF-16 length", () => {
  const clipped = clipCell([{ text: "名前" }], 2);
  expect(
    clipped.reduce((sum, cell) => sum + stringWidth(cell.text), 0),
  ).toBeLessThanOrEqual(2);
  expect(clipped.at(-1)?.text).toBe(GLYPH.ellipsis);
  expect(clipped.some((cell) => /[\uD800-\uDBFF]/.test(cell.text))).toBe(false);
});

test("clipping keeps astral characters intact", () => {
  const clipped = clipCell([{ text: "😀" }], 1);
  expect(clipped.at(-1)?.text).toBe(GLYPH.ellipsis);
  expect(clipped.some((cell) => /[\uD800-\uDBFF]/.test(cell.text))).toBe(false);
});
