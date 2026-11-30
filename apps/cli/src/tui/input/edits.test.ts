import { describe, expect, test } from "bun:test";
import { applyEdit } from "./edits";

const lone =
  /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/;

describe("grapheme-safe editing", () => {
  test("backspace removes a whole astral character", () => {
    const out = applyEdit({ text: "😀", cursor: 2 }, { kind: "backspace" });
    expect(out.text).toBe("");
    expect(out.cursor).toBe(0);
    expect(lone.test(out.text)).toBe(false);
  });

  test("deleteForward removes a whole astral character", () => {
    const out = applyEdit(
      { text: "😀x", cursor: 0 },
      { kind: "deleteForward" },
    );
    expect(out.text).toBe("x");
    expect(lone.test(out.text)).toBe(false);
  });

  test("moveLeft/moveRight never land inside a surrogate pair", () => {
    let view = { text: "a😀b", cursor: 1 };
    view = applyEdit(view, { kind: "moveRight" });
    expect(view.cursor).toBe(3);
    view = applyEdit(view, { kind: "moveLeft" });
    expect(view.cursor).toBe(1);
  });

  test("insert at a grapheme boundary does not split a pair", () => {
    const out = applyEdit(
      { text: "😀", cursor: 2 },
      { kind: "insert", text: "x" },
    );
    expect(out.text).toBe("😀x");
    expect(lone.test(out.text)).toBe(false);
  });

  test("backspace removes a combining cluster as one unit", () => {
    const out = applyEdit(
      { text: "e\u0301", cursor: 2 },
      { kind: "backspace" },
    );
    expect(out.text).toBe("");
    expect(out.cursor).toBe(0);
  });

  test("moveHome at buffer start stays at start even with a leading newline", () => {
    expect(
      applyEdit({ text: "\nabc", cursor: 0 }, { kind: "moveHome" }).cursor,
    ).toBe(0);
  });
});
