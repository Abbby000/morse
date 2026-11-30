import { expect, test } from "bun:test";
import { composerView, windowLine } from "./composer-view";

function visible(line: ReturnType<typeof windowLine>): string {
  return `${line.lead}${line.before}${line.at}${line.after}${line.tail}`;
}

test("a one-column draft still renders the character at the cursor", () => {
  const line = windowLine("abcdef", 3, 1);
  expect(line.at).toBe("d");
  expect(visible(line).length).toBe(1);
});

test("a two-column draft keeps the cursor inside the window", () => {
  const line = windowLine("abcdef", 5, 2);
  expect(line.at).toBe("f");
  expect(visible(line).length).toBe(1);
});

test("a long draft at a normal width keeps the insertion point visible", () => {
  const line = windowLine("abcdefghijklmno", 9, 8);
  expect(line.at).toBe("j");
  expect(line.lead).toBe("…");
  expect(line.tail).toBe("…");
  expect(visible(line).length).toBe(8);
});

test("multiline drafts track the cursor line", () => {
  const view = composerView("first\nsecond\nthird", 8, 20);
  expect(view.cursorLine).toBe(1);
  expect(view.lines[1]?.at).toBe("c");
});
