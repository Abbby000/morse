import { describe, expect, test } from "bun:test";
import { inline, parseMarkdown } from "./text";
import { lineText } from "../theme/tones";

describe("markdown blocks", () => {
  test("headings keep their level", () => {
    const blocks = parseMarkdown("## Plan\n\nbody");
    expect(blocks[0]).toMatchObject({ kind: "heading", level: 2 });
    if (blocks[0]?.kind === "heading")
      expect(lineText(blocks[0].line)).toBe("Plan");
    expect(blocks[1]).toMatchObject({ kind: "paragraph" });
  });

  test("a fenced block keeps blank lines and its language", () => {
    const blocks = parseMarkdown("```ts\nconst a = 1;\n\nconst b = 2;\n```");
    expect(blocks).toEqual([
      {
        kind: "code",
        language: "ts",
        lines: ["const a = 1;", "", "const b = 2;"],
      },
    ]);
  });

  test("an unclosed fence runs to the end instead of dropping text", () => {
    const blocks = parseMarkdown("```\nstill code");
    expect(blocks).toEqual([
      { kind: "code", language: undefined, lines: ["still code"] },
    ]);
  });

  test("consecutive list items form one block and keep their order flag", () => {
    const unordered = parseMarkdown("- one\n- two");
    expect(unordered[0]).toMatchObject({ kind: "list", ordered: false });
    if (unordered[0]?.kind === "list")
      expect(unordered[0].items.map(lineText)).toEqual(["one", "two"]);

    const ordered = parseMarkdown("1. first\n2. second");
    expect(ordered[0]).toMatchObject({ kind: "list", ordered: true });
  });

  test("a change from ordered to unordered starts a new list", () => {
    const blocks = parseMarkdown("1. first\n- second");
    expect(blocks.filter((block) => block.kind === "list")).toHaveLength(2);
  });

  test("quotes group and lose the marker", () => {
    const blocks = parseMarkdown("> one\n> two");
    expect(blocks[0]).toMatchObject({ kind: "quote" });
    if (blocks[0]?.kind === "quote")
      expect(blocks[0].lines.map(lineText)).toEqual(["one", "two"]);
  });

  test("a horizontal rule is its own block", () => {
    expect(parseMarkdown("---")).toEqual([{ kind: "rule" }]);
  });

  test("plain text is one paragraph with one line per source line", () => {
    const blocks = parseMarkdown("first line\nsecond line");
    expect(blocks[0]).toMatchObject({ kind: "paragraph" });
    if (blocks[0]?.kind === "paragraph")
      expect(blocks[0].lines.map(lineText)).toEqual([
        "first line",
        "second line",
      ]);
  });

  test("CRLF input parses the same as LF", () => {
    expect(parseMarkdown("a\r\n\r\nb")).toEqual(parseMarkdown("a\n\nb"));
  });
});

describe("inline markdown", () => {
  test("code, bold, and italic become spans with intent", () => {
    expect(inline("a `b` **c** *d*")).toEqual([
      { text: "a " },
      { text: "b", tone: "code" },
      { text: " " },
      { text: "c", bold: true },
      { text: " " },
      { text: "d", italic: true },
    ]);
  });

  test("underscores work for bold and italic", () => {
    expect(inline("__bold__ _italic_")).toEqual([
      { text: "bold", bold: true },
      { text: " " },
      { text: "italic", italic: true },
    ]);
  });

  test("unclosed markers stay literal", () => {
    expect(inline("a **b")).toEqual([{ text: "a **b" }]);
  });

  test("plain text is one span", () => {
    expect(inline("plain")).toEqual([{ text: "plain" }]);
  });
});
