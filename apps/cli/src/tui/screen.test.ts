import { expect, test } from "bun:test";
import { createScreen } from "./screen";

test("ESC[0J erases from the cursor to the end of the grid", () => {
  const screen = createScreen(6, 3);
  screen.write("abcdef\nghijkl\nmnopqr");
  screen.write("\u001b[2;3H\u001b[0J");
  expect(screen.lines()[0]).toBe("abcdef");
  expect(screen.lines()[1]).toBe("gh");
  expect(screen.cell(2, 0)).toBe(" ");
});

test("ESC[1J erases from the start of the grid to the cursor", () => {
  const screen = createScreen(6, 3);
  screen.write("abcdef\nghijkl\nmnopqr");
  screen.write("\u001b[2;3H\u001b[1J");
  expect(screen.lines()[0]).toBe("");
  expect(screen.lines()[1]).toBe("   jkl");
  expect(screen.lines()[2]).toBe("mnopqr");
});

test("ESC[2J erases the grid and homes the cursor", () => {
  const screen = createScreen(4, 2);
  screen.write("abcd\nefgh");
  screen.write("\u001b[2JZ");
  expect(screen.lines()[0]).toBe("Z");
  expect(screen.cell(1, 0)).toBe(" ");
});

test("wide glyphs occupy two cells and keep later columns aligned", () => {
  const screen = createScreen(8, 1);
  screen.write("你好");
  screen.write("\u001b[1;5HX");
  expect(screen.cell(0, 0)).toBe("你");
  expect(screen.cell(0, 1)).toBe("");
  expect(screen.cell(0, 4)).toBe("X");
  expect(screen.lines()[0]).toBe("你好X");
});

test("ESC[3J keeps the visible grid", () => {
  const screen = createScreen(4, 2);
  screen.write("abcd\nefgh");
  screen.write("\u001b[3J");
  expect(screen.lines()).toEqual(["abcd", "efgh"]);
});
