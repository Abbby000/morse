import { describe, expect, test } from "bun:test";
import { lineText, parseMarkdown } from "../index";

describe("reference definitions", () => {
  test("a definition on the next line renders the link label once", () => {
    const blocks = parseMarkdown("[text][id]\n[id]: /url");
    expect(blocks).toHaveLength(1);
    const block = blocks[0];
    expect(block?.kind).toBe("paragraph");
    if (block?.kind !== "paragraph") return;
    expect(block.lines).toHaveLength(1);
    expect(lineText(block.lines[0] ?? [])).toBe("text");
    expect(block.lines[0]?.[0]?.href).toBe("/url");
  });

  test("a definition after ordinary prose stays literal", () => {
    const blocks = parseMarkdown("Foo\n[x]: /url\n\n[x]");
    expect(blocks).toHaveLength(2);
    const first = blocks[0];
    expect(first?.kind).toBe("paragraph");
    if (first?.kind !== "paragraph") return;
    expect(first.lines.map(lineText)).toEqual(["Foo", "[x]: /url"]);
  });
});
