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

test("ESC[G clamps an out-of-range column to the grid", () => {
  const screen = createScreen(4, 1);
  screen.write("\u001b[99GX");
  expect(screen.cell(0, 3)).toBe("X");
});

test("ESC[1K erases through the cursor and ESC[2K erases the whole row", () => {
  const screen = createScreen(6, 1);
  screen.write("abcdef");
  screen.write("\u001b[1;4H\u001b[1K");
  expect(screen.lines()[0]).toBe("    ef");
  screen.write("\u001b[2K");
  expect(screen.lines()).toEqual([]);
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

test("ESC[H with no parameters homes the cursor", () => {
  const screen = createScreen(4, 2);
  screen.write("abcd\nefgh");
  screen.write("\u001b[HZ");
  expect(screen.lines()).toEqual(["Zbcd", "efgh"]);
});

test("ESC[2;H keeps the requested row and homes the column", () => {
  const screen = createScreen(4, 2);
  screen.write("abcd\nefgh");
  screen.write("\u001b[2;HZ");
  expect(screen.lines()).toEqual(["abcd", "Zfgh"]);
});

test("ESC[A and ESC[B clamp the row to the grid", () => {
  const screen = createScreen(3, 2);
  screen.write("A");
  screen.write("\u001b[9B\rB");
  expect(screen.cell(0, 0)).toBe("A");
  expect(screen.cell(1, 0)).toBe("B");
  screen.write("\u001b[9A\rC");
  expect(screen.cell(0, 0)).toBe("C");
});

test("ESC[C and ESC[D clamp the column to the grid", () => {
  const screen = createScreen(4, 1);
  screen.write("\u001b[9CX");
  expect(screen.cell(0, 3)).toBe("X");
  screen.write("\u001b[9CY");
  expect(screen.cell(0, 3)).toBe("Y");
  screen.write("\u001b[9DZ");
  expect(screen.cell(0, 0)).toBe("Z");
});

test("wrapping keeps the newest row on a one-row grid", () => {
  const screen = createScreen(3, 1);
  screen.write("abc");
  screen.write("d");
  expect(screen.lines()).toEqual(["d"]);
  expect(screen.cell(0, 0)).toBe("d");
});
