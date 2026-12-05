import assert from "node:assert/strict";
import { renderToString } from "ink";
import { createElement } from "react";
import { inline, parseMarkdown, parseMarkdownStreaming } from "@morse/ui/text";
import { lineText } from "@morse/ui/tones";
import { Markdown } from "../components/markdown";

const CORPUS = [
  "Hello **bold** and *italic* and `code`.",
  "**nested *bold italic* end**",
  "Escaped \\* not italic \\* and \\`x\\` and \\[not a link\\](x).",
  'A [link](https://example.com "title") here.',
  "See ![alt](img.png) image.",
  "<https://example.com> autolink",
  "~~struck~~ text",
  "- one\n- two\n- three",
  "3. three\n4. four\n5. five",
  "> quote\n> more",
  "## Heading ##\n\nbody",
  "Setext\n======\n\nSetext2\n------",
  "```ts\nconst a = 1;\nconst b = `x`;\n```",
  "```\nunclosed fence streaming",
  "| Name | Age |\n| :--- | --: |\n| Alice | 30 |\n| Bob | 4 |",
  "| a \\| b | c |\n| --- | --- |\n| x | y |",
  "text with `inline code` and **bold `nested`**",
  "snake_case_name not emphasis",
  "line one\r\nline two\r\n\r\nsecond paragraph",
];

function renderInk(text: string, streaming: boolean): string {
  return renderToString(createElement(Markdown, { text, streaming }), {
    columns: 100,
  });
}

let checks = 0;

for (const source of CORPUS) {
  for (let i = 0; i <= source.length; i += 1) {
    const prefix = source.slice(0, i);
    assert.doesNotThrow(() => parseMarkdownStreaming(prefix));
    assert.deepEqual(
      parseMarkdownStreaming(prefix),
      parseMarkdownStreaming(prefix),
    );
    checks += 2;
  }
}

for (const source of CORPUS) {
  assert.deepEqual(parseMarkdownStreaming(source), parseMarkdown(source));
  checks += 1;
}

for (const source of CORPUS) {
  const expectedParse = parseMarkdown(source);
  const expectedRender = renderInk(source, false);
  let acc = "";
  for (const ch of source) {
    acc += ch;
    assert.doesNotThrow(() => renderInk(acc, true));
    checks += 1;
  }
  assert.deepEqual(parseMarkdown(acc), expectedParse);
  assert.equal(renderInk(acc, false), expectedRender);
  assert.equal(renderInk(acc, true), expectedRender);
  checks += 3;
}

function feedChunks(source: string, chunks: readonly string[]): unknown {
  let acc = "";
  let last = parseMarkdownStreaming(acc);
  for (const chunk of chunks) {
    acc += chunk;
    last = parseMarkdownStreaming(acc);
  }
  assert.equal(acc, source);
  return last;
}

function chunkSizes(source: string, size: number): string[] {
  const chunks: string[] = [];
  for (let i = 0; i < source.length; i += size)
    chunks.push(source.slice(i, i + size));
  return chunks;
}

for (const source of CORPUS) {
  const expected = parseMarkdown(source);
  const expectedRender = renderInk(source, false);
  for (let boundary = 0; boundary <= source.length; boundary += 1) {
    const parsed = feedChunks(source, [
      source.slice(0, boundary),
      source.slice(boundary),
    ]);
    assert.deepEqual(parsed, expected);
    assert.equal(renderInk(source, true), expectedRender);
    checks += 2;
  }
  for (let size = 1; size <= Math.max(1, source.length); size += 1) {
    const parsed = feedChunks(source, chunkSizes(source, size));
    assert.deepEqual(parsed, expected);
    checks += 1;
  }
}

function assertNoRaw(prefix: string, marker: string): void {
  const out = renderInk(prefix, true);
  assert.ok(
    !out.includes(marker),
    `streaming frame leaked raw marker ${marker} in:\n${out}`,
  );
  checks += 1;
}

assertNoRaw("**bold", "**");
assertNoRaw("*italic", "*");
assertNoRaw("`code", "`");
assertNoRaw("```ts\nconst a = 1;", "```");

{
  const bold = parseMarkdownStreaming("**bold").at(0);
  assert.equal(bold?.kind, "paragraph");
  if (bold?.kind === "paragraph") {
    assert.equal(bold.lines[0]?.[0]?.bold, true);
    assert.equal(lineText(bold.lines[0] ?? []), "bold");
  }
  const italic = parseMarkdownStreaming("*it").at(0);
  if (italic?.kind === "paragraph")
    assert.equal(italic.lines[0]?.[0]?.italic, true);
  const code = parseMarkdownStreaming("`x").at(0);
  if (code?.kind === "paragraph")
    assert.equal(code.lines[0]?.[0]?.tone, "code");
  checks += 4;
}

for (const partial of [
  "- one\n- tw",
  "| a | b |\n| -",
  "| a | b |\n| --- | --- |\n| 1 |",
  "```ts\nconst a = 1;",
  "[text](https://example.com",
  "[text",
  "**bold",
  "a \\",
]) {
  assert.doesNotThrow(() => renderInk(partial, true));
  checks += 1;
}

{
  const table = parseMarkdown("| a | b |\n| :--- | ---: |\n| 1 | 2 |").at(0);
  assert.equal(table?.kind, "table");
  if (table?.kind === "table") {
    assert.deepEqual(table.align, ["left", "right"]);
    assert.equal(table.rows.length, 1);
  }
  checks += 3;
}

assert.deepEqual(inline("\\*not italic\\*"), [{ text: "*not italic*" }]);
assert.deepEqual(inline("\\`x\\`"), [{ text: "`x`" }]);
assert.deepEqual(inline("\\[a\\](b)"), [{ text: "[a](b)" }]);
checks += 3;

console.log(
  `markdown streaming ok: ${checks} checks across ${CORPUS.length} sources`,
);
