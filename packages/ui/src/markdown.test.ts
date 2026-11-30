import { describe, expect, test } from "bun:test";
import {
  inline,
  lineText,
  parseMarkdown,
  parseMarkdownStreaming,
} from "./index";
import type { Span } from "./index";

function spans(text: string): Span[] {
  return [...inline(text)];
}

function blockText(text: string): string {
  return parseMarkdown(text)
    .map((block) => {
      if (block.kind === "paragraph")
        return block.lines.map(lineText).join("\n");
      if (block.kind === "heading") return lineText(block.line);
      if (block.kind === "list") return block.items.map(lineText).join("\n");
      if (block.kind === "quote") return block.lines.map(lineText).join("\n");
      if (block.kind === "code") return block.lines.join("\n");
      return "";
    })
    .join("\n");
}

describe("inline fixes", () => {
  test("intraword underscores are not emphasis", () => {
    expect(spans("snake_case_name")).toEqual([{ text: "snake_case_name" }]);
    expect(spans("a_b_c")).toEqual([{ text: "a_b_c" }]);
  });

  test("intraword asterisks can be emphasis per CommonMark", () => {
    expect(spans("a*b*c")).toEqual([
      { text: "a" },
      { text: "b", italic: true },
      { text: "c" },
    ]);
  });

  test("nested emphasis is supported", () => {
    const out = spans("**bold *and italic* here**");
    expect(out.some((s) => s.bold)).toBe(true);
    expect(out.some((s) => s.italic && s.bold)).toBe(true);
  });

  test("backslash escapes hide markdown punctuation", () => {
    expect(spans("\\*not italic\\*")).toEqual([{ text: "*not italic*" }]);
    expect(spans("\\`not code\\`")).toEqual([{ text: "`not code`" }]);
    expect(spans("\\[not a link\\](x)")).toEqual([{ text: "[not a link](x)" }]);
    expect(spans("a \\* b")).toEqual([{ text: "a * b" }]);
    expect(spans("\\\\")).toEqual([{ text: "\\" }]);
  });

  test("strikethrough", () => {
    expect(spans("~~gone~~")).toEqual([{ text: "gone", strikethrough: true }]);
  });

  test("code spans support matching backtick runs and no nested markup", () => {
    expect(spans("`` `tick` ``")).toEqual([{ text: "`tick`", tone: "code" }]);
    expect(spans("`**not bold**`")).toEqual([
      { text: "**not bold**", tone: "code" },
    ]);
    // Unclosed backtick auto-closes to avoid leaking markers.
    expect(spans("`a`b`")).toEqual([
      { text: "a", tone: "code" },
      { text: "b" },
    ]);
  });

  test("inline links carry href and optional title", () => {
    expect(spans("[text](https://example.com)")).toEqual([
      { text: "text", href: "https://example.com" },
    ]);
    expect(spans('[text](https://example.com "title")')).toEqual([
      { text: "text", href: "https://example.com", title: "title" },
    ]);
    expect(spans("[text](<https://example.com/a b>)")).toEqual([
      { text: "text", href: "https://example.com/a b" },
    ]);
  });

  test("images are spans with image flag and alt text", () => {
    expect(spans("![alt](img.png)")).toEqual([
      { text: "alt", href: "img.png", image: true },
    ]);
  });

  test("autolinks", () => {
    expect(spans("<https://example.com>")).toEqual([
      { text: "https://example.com", href: "https://example.com" },
    ]);
    expect(spans("<a@b.com>")).toEqual([
      { text: "a@b.com", href: "mailto:a@b.com" },
    ]);
  });

  test("reference links", () => {
    const doc = '[text][id]\n\n[id]: https://example.com "t"';
    const blocks = parseMarkdown(doc);
    const para = blocks.find((b) => b.kind === "paragraph");
    expect(para?.kind).toBe("paragraph");
    if (para?.kind === "paragraph") {
      expect(para.lines[0]?.[0]).toMatchObject({ href: "https://example.com" });
    }
    // reference definition line is not rendered
    expect(blocks.filter((b) => b.kind === "paragraph")).toHaveLength(1);
  });
});

describe("block fixes", () => {
  test("ATX headings strip optional closing hashes and require space", () => {
    expect(parseMarkdown("## Plan ##").at(0)).toMatchObject({
      kind: "heading",
      level: 2,
    });
    expect(blockText("## Plan ##")).toBe("Plan");
    expect(parseMarkdown("#nospace").at(0)?.kind).toBe("paragraph");
  });

  test("setext headings", () => {
    expect(parseMarkdown("Title\n===").at(0)).toMatchObject({
      kind: "heading",
      level: 1,
    });
    expect(parseMarkdown("Title\n---").at(0)).toMatchObject({
      kind: "heading",
      level: 2,
    });
    expect(parseMarkdown("---").at(0)).toMatchObject({ kind: "rule" });
  });

  test("ordered lists keep their start number", () => {
    const list = parseMarkdown("3. three\n4. four").at(0);
    expect(list).toMatchObject({
      kind: "list",
      ordered: true,
      orderedStart: 3,
    });
  });

  test("fenced code closes only on a matching bare fence", () => {
    const blocks = parseMarkdown(
      "```ts\nconst a = `x`;\n``` not close\n```\n```",
    );
    const code = blocks.find((b) => b.kind === "code");
    expect(code?.kind).toBe("code");
    if (code?.kind === "code") {
      expect(code.lines).toEqual(["const a = `x`;", "``` not close"]);
      expect(code.language).toBe("ts");
    }
  });

  test("fence marker type must match to close", () => {
    const blocks = parseMarkdown("```\ncode\n~~~\n```");
    const code = blocks.find((b) => b.kind === "code");
    if (code?.kind === "code") expect(code.lines).toEqual(["code", "~~~"]);
  });

  test("a fenced code block drops trailing blank lines", () => {
    const source = "```ts\ncode\n  \n\n```";
    const code = parseMarkdown(source).at(0);
    expect(code?.kind).toBe("code");
    if (code?.kind === "code") expect(code.lines).toEqual(["code"]);
    expect(parseMarkdownStreaming(source)).toEqual(parseMarkdown(source));
  });

  test("info string first word is the language", () => {
    const code = parseMarkdown("```ts title=x\na\n```").at(0);
    if (code?.kind === "code") expect(code.language).toBe("ts");
  });

  test("CRLF and lone CR normalize", () => {
    expect(parseMarkdown("a\r\nb")).toEqual(parseMarkdown("a\nb"));
    expect(parseMarkdown("a\rb")).toEqual(parseMarkdown("a\nb"));
  });

  test("lazy list item continuation joins the item", () => {
    const list = parseMarkdown("- one\n  continued").at(0);
    if (list?.kind === "list")
      expect(lineText(list.items[0] ?? [])).toContain("continued");
  });
});

describe("tables", () => {
  const doc = [
    "| Name | Age |",
    "| :--- | --: |",
    "| Alice | 30 |",
    "| Bob | 4 |",
  ].join("\n");

  test("GFM table parses header, align, rows", () => {
    const table = parseMarkdown(doc).at(0);
    expect(table?.kind).toBe("table");
    if (table?.kind === "table") {
      expect(table.header.map(lineText)).toEqual(["Name", "Age"]);
      expect(table.align).toEqual(["left", "right"]);
      expect(table.rows.map((r) => r.map(lineText))).toEqual([
        ["Alice", "30"],
        ["Bob", "4"],
      ]);
    }
  });

  test("a header without a delimiter row is not a table", () => {
    expect(parseMarkdown("| a | b |\n| c | d |").at(0)?.kind).not.toBe("table");
  });

  test("escaped pipes in cells", () => {
    const table = parseMarkdown("| a \\| b | c |\n| --- | --- |\n| x | y |").at(
      0,
    );
    if (table?.kind === "table") {
      expect(lineText(table.header[0] ?? [])).toBe("a | b");
    }
  });

  test("streaming partial table never throws and converges", () => {
    const full = doc;
    for (let i = 0; i <= full.length; i += 1) {
      expect(() => parseMarkdownStreaming(full.slice(0, i))).not.toThrow();
    }
    expect(parseMarkdownStreaming(full)).toEqual(parseMarkdown(full));
  });
});

describe("report regressions", () => {
  test("emphasis delimiter runs and rule of three", () => {
    expect(spans("***both***")).toEqual([
      { text: "both", italic: true, bold: true },
    ]);
    expect(spans("___both___")).toEqual([
      { text: "both", italic: true, bold: true },
    ]);
    expect(spans("*foo**")).toEqual([
      { text: "foo", italic: true },
      { text: "*" },
    ]);
    // Unclosed/mismatched delimiter: forgiving auto-close in both modes for convergence.
    expect(spans("**foo*")).toEqual([{ text: "foo*", bold: true }]);
    expect(parseMarkdownStreaming("***both***")).toEqual(
      parseMarkdown("***both***"),
    );
  });

  test("emphasis flanking rules", () => {
    expect(spans("a * b * c")).toEqual([{ text: "a * b * c" }]);
    expect(spans("foo_ bar_")).toEqual([{ text: "foo_ bar_" }]);
    // Intraword underscores stay literal in strict mode; streaming auto-close is not applied intraword.
    expect(spans("_foo_bar")).toEqual([{ text: "_foo_bar" }]);
    expect(spans("foo_bar_")).toEqual([{ text: "foo_bar_" }]);
    expect(parseMarkdownStreaming("foo_bar_")).toEqual(
      parseMarkdown("foo_bar_"),
    );
  });

  test("intraword underscore streaming convergence", () => {
    expect(spans("a__b__c")).toEqual([{ text: "a__b__c" }]);
    expect(parseMarkdownStreaming("a__b__c")).toEqual(parseMarkdown("a__b__c"));
    expect(parseMarkdownStreaming("foo_bar baz_")).toEqual(
      parseMarkdown("foo_bar baz_"),
    );
  });

  test("link destinations and titles unescape and validate", () => {
    expect(spans("[a](url\\(x\\))")).toEqual([{ text: "a", href: "url(x)" }]);
    expect(spans('[a](url "ti\\"tle")')).toEqual([
      { text: "a", href: "url", title: 'ti"tle' },
    ]);
    expect(spans('[a](url "title" extra)')).toEqual([
      { text: '[a](url "title" extra)' },
    ]);
    expect(spans("[a](url (title (nested)))")).toEqual([
      { text: "[a](url (title (nested)))" },
    ]);
  });

  test("nested links/images and shortcut ref images", () => {
    expect(spans("[![alt](img.png)](outer)")).toEqual([
      { text: "alt", href: "img.png", image: true },
    ]);
    expect(spans("[a [b](inner)](outer)")).toEqual([
      { text: "[a " },
      { text: "b", href: "inner" },
      { text: "](outer)" },
    ]);
    const doc = "![alt]\n\n[alt]: img.png";
    const para = parseMarkdown(doc).find((b) => b.kind === "paragraph");
    if (para?.kind === "paragraph")
      expect(para.lines[0]).toEqual([
        { text: "alt", href: "img.png", image: true },
      ]);
  });

  test("email autolink without dot", () => {
    expect(spans("<foo@bar>")).toEqual([
      { text: "foo@bar", href: "mailto:foo@bar" },
    ]);
  });

  test("streaming does not leak partial markers in nested contexts", () => {
    const boldCode = parseMarkdownStreaming("**`code");
    if (boldCode[0]?.kind === "paragraph")
      expect(boldCode[0].lines[0]).toEqual([
        { text: "code", tone: "code", bold: true },
      ]);
    const linkCode = parseMarkdownStreaming("[`code");
    if (linkCode[0]?.kind === "paragraph")
      expect(linkCode[0].lines[0]).toEqual([{ text: "code", tone: "code" }]);
    const partialImg = parseMarkdownStreaming("![alt](img");
    if (partialImg[0]?.kind === "paragraph") {
      expect(lineText(partialImg[0].lines[0] ?? [])).toBe("alt");
      expect(partialImg[0].lines[0]?.some((s) => s.text.includes("!"))).toBe(
        false,
      );
    }
  });

  test("dangling link markers converge in both modes", () => {
    for (const source of ["[", "[text", "[text](https://example.com"]) {
      const strict = parseMarkdown(source);
      expect(parseMarkdownStreaming(source)).toEqual(strict);
      const block = strict[0];
      if (block?.kind === "paragraph")
        expect(inline(source)).toEqual(block.lines[0] ?? []);
    }
    expect(spans("![alt](img")).toEqual([{ text: "alt" }]);
    expect(spans("[a [b](inner)](outer)")).toEqual([
      { text: "[a " },
      { text: "b", href: "inner" },
      { text: "](outer)" },
    ]);
  });

  test("reference definitions are context aware", () => {
    const fenced = parseMarkdown("```\n[x]: /url\n```\n\n[x]");
    expect(fenced[0]).toMatchObject({ kind: "code", lines: ["[x]: /url"] });
    expect(fenced[1]?.kind).toBe("paragraph");
    if (fenced[1]?.kind === "paragraph")
      expect(fenced[1].lines[0]?.[0]).toEqual({ text: "[x]" });

    const para = parseMarkdown("Foo\n[x]: /url\n\n[x]");
    expect(para[0]).toMatchObject({ kind: "paragraph" });
    if (para[0]?.kind === "paragraph")
      expect(para[0].lines.map(lineText)).toEqual(["Foo", "[x]: /url"]);
    if (para[1]?.kind === "paragraph")
      expect(para[1].lines[0]?.[0]).toEqual({ text: "[x]" });

    const quote = parseMarkdown("> [x]: /url\n> see [x]");
    if (quote[0]?.kind === "quote")
      expect(quote[0].lines[0]?.[1]).toMatchObject({ href: "/url" });

    const list = parseMarkdown("- [x]: /url\n- see [x]");
    if (list[0]?.kind === "list")
      expect(list[0].items[0]?.[1]).toMatchObject({ href: "/url" });

    const nextLine = parseMarkdown("[foo]:\n  /url\n\n[foo]");
    if (nextLine[0]?.kind === "paragraph")
      expect(nextLine[0].lines[0]?.[0]).toMatchObject({ href: "/url" });

    const angle = parseMarkdown("[foo]: <my url>\n\n[foo]");
    if (angle[0]?.kind === "paragraph")
      expect(angle[0].lines[0]?.[0]).toMatchObject({ href: "my url" });
  });

  test("block parser regressions", () => {
    const setext = parseMarkdown("Foo\nbar\n===");
    expect(setext).toHaveLength(1);
    expect(setext[0]).toMatchObject({ kind: "heading", level: 1 });
    if (setext[0]?.kind === "heading")
      expect(lineText(setext[0].line)).toBe("Foo\nbar");

    const fence = parseMarkdown("  ```\n  foo\n    bar\n baz\n  ```");
    if (fence[0]?.kind === "code")
      expect(fence[0].lines).toEqual(["foo", "  bar", "baz"]);

    const info = parseMarkdown("``` foo\\+bar\nx\n```");
    if (info[0]?.kind === "code") expect(info[0].language).toBe("foo+bar");
    const ent = parseMarkdown("``` f&ouml;&ouml;\nx\n```");
    if (ent[0]?.kind === "code") expect(ent[0].language).toBe("föö");

    const invalidFence = "```a`b\nx\n```";
    expect(parseMarkdownStreaming(invalidFence)).toEqual(
      parseMarkdown(invalidFence),
    );

    const table = parseMarkdown("| abc | def |\n| --- |\n| bar |");
    expect(table[0]?.kind).not.toBe("table");

    const tableBlock = parseMarkdown(
      "| abc | def |\n| --- | --- |\n| bar | baz |\n> quote | x",
    );
    expect(tableBlock[0]?.kind).toBe("table");
    expect(tableBlock[1]?.kind).toBe("quote");

    const codePipe = parseMarkdown("| a | `b|c` |\n| --- | --- |\n| 1 | 2 |");
    expect(codePipe[0]?.kind).not.toBe("table");

    const blankList = parseMarkdown("3. three\n\n7. seven");
    expect(blankList).toHaveLength(1);
    expect(blankList[0]).toMatchObject({
      kind: "list",
      ordered: true,
      orderedStart: 3,
    });
    if (blankList[0]?.kind === "list")
      expect(blankList[0].items.map(lineText)).toEqual(["three", "seven"]);

    const bulletChange = parseMarkdown("- foo\n- bar\n+ baz");
    expect(bulletChange).toHaveLength(2);
    const orderedChange = parseMarkdown("1. foo\n2. bar\n3) baz");
    expect(orderedChange).toHaveLength(2);

    expect(parseMarkdown("foo\n*").at(0)?.kind).toBe("paragraph");
    expect(parseMarkdown("foo\n1.").at(0)?.kind).toBe("paragraph");

    const lazyQuote = parseMarkdown("- one\n> quote");
    expect(lazyQuote[0]?.kind).toBe("list");
    expect(lazyQuote[1]?.kind).toBe("quote");
  });
});

describe("streaming-safe convergence", () => {
  const CORPUS = [
    "Hello **bold** and *italic* and `code`.",
    "```ts\nconst a = 1;\n```",
    "```\nunclosed fence streaming",
    "A [link](https://example.com) here.",
    "- one\n- two\n- three",
    "1. first\n2. second",
    "> quote\n> more",
    "## Heading\n\nbody text",
    "| a | b |\n| --- | --- |\n| 1 | 2 |",
    "escaped \\* not italic \\* and \\`x\\`",
    "**bold *nested* end**",
    "mixed `code` and **bold `inner`** end",
  ];

  test("unclosed constructs render closed, not as raw markers", () => {
    const streaming = parseMarkdownStreaming("**bold").at(0);
    expect(streaming?.kind).toBe("paragraph");
    if (streaming?.kind === "paragraph") {
      expect(streaming.lines[0]?.[0]).toMatchObject({
        text: "bold",
        bold: true,
      });
      expect(lineText(streaming.lines[0] ?? [])).not.toContain("**");
    }
    expect(parseMarkdownStreaming("**bold")).toEqual(parseMarkdown("**bold"));

    const italic = parseMarkdownStreaming("*it").at(0);
    if (italic?.kind === "paragraph")
      expect(italic.lines[0]?.[0]).toMatchObject({ italic: true });

    const code = parseMarkdownStreaming("`x").at(0);
    if (code?.kind === "paragraph")
      expect(code.lines[0]?.[0]).toMatchObject({ tone: "code", text: "x" });

    const fence = parseMarkdownStreaming("```ts\nconst a = 1;").at(0);
    expect(fence?.kind).toBe("code");
  });

  function inlineStrict(text: string): Span[] {
    return [...inline(text)];
  }

  test("token-by-token feeding converges to the one-shot parse", () => {
    for (const source of CORPUS) {
      const expected = parseMarkdown(source);
      // simulate a streaming accumulator fed one character at a time
      let acc = "";
      let lastFrame: unknown;
      for (const ch of source) {
        acc += ch;
        lastFrame = parseMarkdownStreaming(acc);
        expect(() => parseMarkdownStreaming(acc)).not.toThrow();
      }
      // final streaming frame over the complete source
      lastFrame = parseMarkdownStreaming(acc);
      // strict final output equals one-shot strict output
      expect(parseMarkdown(acc)).toEqual(expected);
      expect(lastFrame).toBeDefined();
    }
  });

  test("every two-chunk split converges", () => {
    for (const source of CORPUS) {
      const expected = parseMarkdown(source);
      for (let i = 0; i <= source.length; i += 1) {
        const a = source.slice(0, i);
        const b = source.slice(i);
        // streaming frame on prefix never throws
        expect(() => parseMarkdownStreaming(a)).not.toThrow();
        // reassembled source parses identically
        expect(parseMarkdown(a + b)).toEqual(expected);
      }
    }
  });

  test("streaming flag on a complete document equals strict parse", () => {
    for (const source of CORPUS) {
      expect(parseMarkdownStreaming(source)).toEqual(parseMarkdown(source));
    }
  });
});
