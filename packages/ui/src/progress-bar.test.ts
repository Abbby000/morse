import { describe, expect, test } from "bun:test";
import {
  progressBarCells,
  progressBarText,
  PROGRESS_FULL,
  PROGRESS_PARTIALS,
} from "./progress-bar";

describe("progress bar (grok progress_bar.rs)", () => {
  test("empty and full bars span the whole width", () => {
    expect(progressBarText(5, 0)).toBe("     ");
    expect(progressBarText(5, 1)).toBe(PROGRESS_FULL.repeat(5));
    expect(progressBarText(5, 2)).toBe(PROGRESS_FULL.repeat(5));
    expect(progressBarText(5, -1)).toBe("     ");
  });

  test("a half bar fills whole cells only", () => {
    expect(progressBarText(4, 0.5)).toBe(`${PROGRESS_FULL}${PROGRESS_FULL}  `);
  });

  test("the partial cell is the grok eighth glyph", () => {
    expect(progressBarText(4, 0.625)).toBe(
      `${PROGRESS_FULL}${PROGRESS_FULL}${PROGRESS_PARTIALS[3]} `,
    );
    const kinds = progressBarCells(4, 0.625).map((cell) => cell.kind);
    expect(kinds).toEqual(["fill", "fill", "partial", "empty"]);
  });

  test("fill rounds to whole eighths", () => {
    // 1/16 of the bar is 2 of 32 eighths: the 2/8 partial.
    expect(progressBarText(4, 1 / 16)).toBe(`${PROGRESS_PARTIALS[1]}   `);
    // Below half an eighth rounds to empty.
    expect(progressBarText(4, 0.001)).toBe("    ");
  });

  test("zero width draws nothing", () => {
    expect(progressBarCells(0, 0.5)).toEqual([]);
    expect(progressBarText(0, 0.5)).toBe("");
  });
});
