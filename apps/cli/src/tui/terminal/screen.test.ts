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

const WIDE_RANGES: ReadonlyArray<readonly [number, number]> = [
  [0x1100, 0x115f],
  [0x2e80, 0xa4cf],
  [0xac00, 0xd7a3],
  [0xf900, 0xfaff],
  [0xfe10, 0xfe19],
  [0xfe30, 0xfe6f],
  [0xff00, 0xff60],
  [0xffe0, 0xffe6],
  [0x1f300, 0x1faff],
  [0x20000, 0x3fffd],
];

function displayWidth(line: string): number {
  let width = 0;
  for (const ch of line) {
    const code = ch.codePointAt(0) ?? 0;
    const wide = WIDE_RANGES.some(([lo, hi]) => code >= lo && code <= hi);
    width += wide ? 2 : 1;
  }
  return width;
}

test("a long line wraps at 40 and 60 columns without exceeding the width or losing content", () => {
  const long = "0123456789".repeat(10);
  for (const columns of [40, 60]) {
    const screen = createScreen(columns, 6);
    screen.write(`${long}\nNEXT`);
    for (const line of screen.lines()) {
      expect(displayWidth(line)).toBeLessThanOrEqual(columns);
    }
    expect(screen.lines().join("")).toBe(`${long}NEXT`);
    expect(screen.lines()[0]).toBe(long.slice(0, columns));
    expect(screen.lines().at(-1)).toBe("NEXT");
  }
});

test("status and path text fits 40 and 60 columns with every character kept in order", () => {
  const status =
    "/home/user/a/very/long/project/path/morse_code claude-opus 1200 tokens ctx 42% running";
  for (const columns of [40, 60]) {
    const screen = createScreen(columns, 6);
    screen.write(status);
    for (const line of screen.lines()) {
      expect(displayWidth(line)).toBeLessThanOrEqual(columns);
    }
    expect(screen.lines().join("")).toBe(status);
  }
});

test("a wide glyph that would cross the last column moves whole to the next row at 40 and 60 columns", () => {
  for (const columns of [40, 60]) {
    const screen = createScreen(columns, 4);
    screen.write(`${"a".repeat(columns - 1)}\u4f60b`);
    for (const line of screen.lines()) {
      expect(displayWidth(line)).toBeLessThanOrEqual(columns);
    }
    expect(screen.lines()).toEqual(["a".repeat(columns - 1), "\u4f60b"]);
  }
});

test("a wide glyph that exactly fills the row stays on that row at 40 and 60 columns", () => {
  for (const columns of [40, 60]) {
    const screen = createScreen(columns, 4);
    screen.write(`${"a".repeat(columns - 2)}\u4f60b`);
    for (const line of screen.lines()) {
      expect(displayWidth(line)).toBeLessThanOrEqual(columns);
    }
    expect(screen.lines()).toEqual([`${"a".repeat(columns - 2)}\u4f60`, "b"]);
  }
});

test("styled text crossing the wrap boundary at 40 and 60 columns leaves no escape fragments", () => {
  for (const columns of [40, 60]) {
    const screen = createScreen(columns, 4);
    screen.write(`\u001b[1;31m${"x".repeat(columns + 5)}\u001b[0mY`);
    for (const line of screen.lines()) {
      expect(displayWidth(line)).toBeLessThanOrEqual(columns);
    }
    expect(screen.text()).not.toContain("\u001b");
    expect(screen.text()).not.toContain("[1;31m");
    expect(screen.lines().join("")).toBe(`${"x".repeat(columns + 5)}Y`);
  }
});

test("an OSC hyperlink crossing the wrap boundary at 40 and 60 columns leaves no escape fragments", () => {
  for (const columns of [40, 60]) {
    const screen = createScreen(columns, 4);
    screen.write(
      `\u001b]8;;https://example.com\u0007${"y".repeat(columns + 3)}\u001b]8;;\u0007Z`,
    );
    for (const line of screen.lines()) {
      expect(displayWidth(line)).toBeLessThanOrEqual(columns);
    }
    expect(screen.text()).not.toContain("\u001b");
    expect(screen.text()).not.toContain("https://example.com");
    expect(screen.lines().join("")).toBe(`${"y".repeat(columns + 3)}Z`);
  }
});

test("a line that exactly fills 40 or 60 columns adds no blank row before the next line", () => {
  for (const columns of [40, 60]) {
    const screen = createScreen(columns, 4);
    screen.write(`${"q".repeat(columns)}\nNEXT`);
    expect(screen.lines()).toEqual(["q".repeat(columns), "NEXT"]);
  }
});

test("scrolling keeps the newest rows once at 40 columns with no row dropped twice or duplicated", () => {
  const screen = createScreen(40, 5);
  screen.write(["r0", "r1", "r2", "r3", "r4", "r5", "r6", "r7"].join("\n"));
  expect(screen.lines()).toEqual(["r3", "r4", "r5", "r6", "r7"]);
});

test("a wrapped long line followed by a short line keeps every row exactly once at 40 columns", () => {
  const long = "0123456789".repeat(10);
  const screen = createScreen(40, 4);
  screen.write(`${long}\nEND`);
  expect(screen.lines()).toEqual([
    long.slice(0, 40),
    long.slice(40, 80),
    long.slice(80),
    "END",
  ]);
});

test("a CSI sequence split across writes renders as styling, not literal text", () => {
  const screen = createScreen(40, 4);
  screen.write("\u001b[31");
  screen.write("mRED");
  expect(screen.lines()).toEqual(["RED"]);
});

test("a lone ESC at the end of a write joins the sequence in the next write", () => {
  const screen = createScreen(40, 4);
  screen.write("\u001b");
  screen.write("[32mGREEN");
  expect(screen.lines()).toEqual(["GREEN"]);
});

test("an OSC sequence split across writes renders as a link, not literal text", () => {
  const screen = createScreen(40, 4);
  screen.write("\u001b]8;;https://example.com");
  screen.write("\u0007LINK");
  expect(screen.lines()).toEqual(["LINK"]);
});

test("a surrogate pair split across writes renders exactly as one written whole at 40 columns", () => {
  const whole = createScreen(40, 4);
  whole.write("\uD83D\uDE00x");
  const split = createScreen(40, 4);
  split.write("\uD83D");
  split.write("\uDE00x");
  expect(split.lines()).toEqual(["\uD83D\uDE00x"]);
  expect(split.lines()).toEqual(whole.lines());
  expect(split.cell(0, 2)).toBe("x");
});
