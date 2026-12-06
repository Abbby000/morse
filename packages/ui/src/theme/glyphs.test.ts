import { describe, expect, test } from "bun:test";
import {
  GLYPH,
  GLYPHS,
  glyphWidth,
  isSingleCellGlyph,
  SPINNER_FRAMES,
  type SpinnerFrame,
} from "./glyphs";

describe("glyphs", () => {
  test("every glyph occupies one narrow cell", () => {
    for (const spec of GLYPHS) {
      expect({
        glyph: spec.glyph,
        narrow: isSingleCellGlyph(spec.glyph),
      }).toMatchObject({ narrow: true });
    }
  });

  test("the spinner has five distinct plus-like frames", () => {
    expect(SPINNER_FRAMES).toHaveLength(5);
    expect(new Set(SPINNER_FRAMES).size).toBe(5);
    for (const frame of SPINNER_FRAMES) {
      expect(isSingleCellGlyph(frame)).toBe(true);
    }
  });

  test("braille is absent", () => {
    for (const spec of GLYPHS) {
      expect(spec.code >= 0x2800 && spec.code <= 0x28ff).toBe(false);
    }
  });

  test("each declared code matches the glyph", () => {
    for (const spec of GLYPHS) {
      expect(spec.glyph.codePointAt(0)).toBe(spec.code);
    }
  });

  test("the registry covers every named glyph", () => {
    const drawn = new Set(GLYPHS.map((spec) => spec.glyph));
    for (const glyph of Object.values(GLYPH))
      expect(drawn.has(glyph)).toBe(true);
  });

  test("a double-width or multi-code-point glyph is refused", () => {
    expect(isSingleCellGlyph("✅")).toBe(false);
    expect(isSingleCellGlyph("✔️")).toBe(false);
    expect(isSingleCellGlyph("ab")).toBe(false);
  });

  test("combining marks draw on the base and add no cell", () => {
    expect(glyphWidth("e\u0301")).toBe(1);
    expect(glyphWidth("e\u0301\u0300")).toBe(1);
    expect(glyphWidth("界\u0301")).toBe(2);
    expect(glyphWidth("\u0301")).toBe(0);
    expect(isSingleCellGlyph("e\u0301")).toBe(true);
    expect(isSingleCellGlyph("\u0301")).toBe(false);
  });

  test("the spinner frame type is the registry's own", () => {
    const frame: SpinnerFrame = SPINNER_FRAMES[0];
    expect(GLYPHS.some((spec) => spec.glyph === frame)).toBe(true);
  });
});
