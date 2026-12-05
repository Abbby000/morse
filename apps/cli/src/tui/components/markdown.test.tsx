import { describe, expect, test } from "bun:test";
import { renderToString } from "ink";
import stringWidth from "string-width";
import { GLYPH } from "@morse/ui/glyphs";
import { Markdown } from "./markdown";

function render(text: string): string {
  return renderToString(<Markdown text={text} />, { columns: 100 });
}

function plain(text: string): string {
  return text.replace(/\u001b\[[0-9;]*m/g, "");
}

function widths(text: string): number[] {
  return text
    .split("\n")
    .filter((line) => line.trim() !== "")
    .map((line) => stringWidth(line));
}

describe("markdown rendering", () => {
  test("table columns use terminal width for wide characters", () => {
    const out = render("| 名前 | b |\n| --- | --- |\n| A | B |");
    const rows = widths(out);
    expect(new Set(rows).size).toBe(1);
  });

  test("a table draws the grok box border around every row", () => {
    const out = plain(render("| a | b |\n| --- | --- |\n| 1 | 2 |"));
    const rows = out.split("\n").filter((line) => line.trim() !== "");
    expect(rows[0]).toContain("┌");
    expect(rows[0]).toContain("┬");
    expect(rows[0]).toContain("┐");
    expect(rows[1]).toContain("│ a │ b │");
    expect(rows[2]).toContain("├");
    expect(rows[3]).toContain("│ 1 │ 2 │");
    expect(rows[rows.length - 1]).toContain("└");
    expect(rows[rows.length - 1]).toContain("┘");
    expect(new Set(widths(out)).size).toBe(1);
  });

  test("table columns ignore SGR escapes inside cells", () => {
    const out = render(
      "| \u001b[31mred\u001b[0m | b |\n| --- | --- |\n| x | y |",
    );
    const rows = widths(out);
    expect(new Set(rows).size).toBe(1);
  });

  test("table columns include the rendered link target", () => {
    const out = render(
      "| [x](https://example.com) | b |\n| --- | --- |\n| 1 | 2 |",
    );
    const rows = widths(out);
    expect(new Set(rows).size).toBe(1);
  });

  test("a styled link label prints its target once", () => {
    const out = render("a [x **y**](https://e.com) z");
    expect(out.split("https://e.com").length - 1).toBe(1);
  });

  test("streaming frames still close unclosed emphasis", () => {
    const out = renderToString(<Markdown text="*text" streaming />, {
      columns: 100,
    });
    expect(plain(out)).toBe("text");
  });

  test("a styled link prints its target after the whole label", () => {
    const out = plain(render("a [x **y**](https://e.com) z"));
    expect(out).toBe("a x y (https://e.com) z");
  });

  test("a horizontal rule fits a narrow terminal", () => {
    const out = renderToString(<Markdown text="---" />, { columns: 3 });
    const rows = out
      .replace(/\u001b\[[0-9;?]*[A-Za-z]/g, "")
      .split("\n")
      .filter((line) => line.trim() !== "");
    expect(rows.length).toBeGreaterThan(0);
    for (const row of rows) {
      expect([...row].every((ch) => ch === GLYPH.rule)).toBe(true);
      expect(stringWidth(row)).toBeLessThanOrEqual(3);
    }
  });

  test("completed markdown separates blocks", () => {
    const out = plain(
      render("# Heading\n\nFirst paragraph\n\n- alpha\n- beta"),
    );
    const rows = out
      .split("\n")
      .filter((row, index) => index > 0 || row !== "");
    expect(rows[0]).toBe("Heading");
    expect(rows[1]?.trim()).toBe("");
    expect(rows[2]).toBe("First paragraph");
    expect(rows[3]?.trim()).toBe("");
    expect(rows[4]).toBe(`${GLYPH.bullet} alpha`);
  });

  test("streaming keeps one blank row between blocks", () => {
    const out = plain(
      renderToString(
        <Markdown
          text={"# Heading\n\nFirst paragraph\n\n- alpha\n- beta"}
          streaming
        />,
      ),
    );
    const rows = out
      .split("\n")
      .filter((row, index) => index > 0 || row !== "");
    expect(rows[0]).toBe("Heading");
    expect(rows[1]?.trim()).toBe("");
    expect(rows[2]).toBe("First paragraph");
    expect(rows[3]?.trim()).toBe("");
    expect(rows[4]).toBe(`${GLYPH.bullet} alpha`);
    expect(rows[5]).toBe(`${GLYPH.bullet} beta`);
  });

  test("streaming lines do not print raw block markers", () => {
    const out = renderToString(
      <Markdown text={"# Title\n\n- alpha\n\n2. beta"} streaming />,
      { columns: 100 },
    );
    expect(out).toContain("Title");
    expect(out).toContain(`${GLYPH.bullet} alpha`);
    expect(out).toContain("2. beta");
    expect(out).not.toContain("# Title");
    expect(out).not.toContain("- alpha");
  });

  test("a blockquote draws the grok bar instead of the angle bracket", () => {
    expect(plain(render("> quoted words"))).toContain(
      `${GLYPH.quoteBar} quoted words`,
    );
    expect(plain(render("> quoted words"))).not.toContain("> quoted");
    const streamed = plain(
      renderToString(<Markdown text="> quoted words" streaming />, {
        columns: 100,
      }),
    );
    expect(streamed).toContain(`${GLYPH.quoteBar} quoted words`);
  });

  test("streaming keeps inline code text without raw backticks", () => {
    const out = renderToString(
      <Markdown text={"Run `bun test` now"} streaming />,
      {
        columns: 100,
      },
    );
    expect(plain(out)).toBe("Run bun test now");
  });
});
