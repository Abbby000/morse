import { describe, expect, test } from "bun:test";
import { renderToString } from "ink";
import stringWidth from "string-width";
import { GLYPH } from "@morse/ui";
import { Markdown } from "./markdown";

function render(text: string): string {
  return renderToString(<Markdown text={text} />, { columns: 100 });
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

  test("streaming lines do not print raw block markers", () => {
    const out = renderToString(
      <Markdown text={"# Title\n\n- alpha\n\n2. beta"} streaming />,
      { columns: 100 },
    );
    expect(out).toContain("Title");
    expect(out).toContain(`${GLYPH.separator} alpha`);
    expect(out).toContain("2. beta");
    expect(out).not.toContain("# Title");
    expect(out).not.toContain("- alpha");
  });
});
