/**
 * Markdown into renderer-neutral blocks and spans.
 *
 * A terminal maps a span to an ANSI color, a browser maps the same span to a
 * CSS class. Nothing here knows which one is asking.
 */
import type { Line, Span } from "./tones";

export type MarkdownBlock =
  | { readonly kind: "heading"; readonly level: number; readonly line: Line }
  | { readonly kind: "paragraph"; readonly lines: readonly Line[] }
  | {
      readonly kind: "code";
      readonly language: string | undefined;
      readonly lines: readonly string[];
    }
  | {
      readonly kind: "list";
      readonly ordered: boolean;
      readonly items: readonly Line[];
    }
  | { readonly kind: "quote"; readonly lines: readonly Line[] }
  | { readonly kind: "rule" };

const HEADING = /^(#{1,6})\s+(.*)$/;
const RULE = /^\s{0,3}([-*_])(?:\s*\1){2,}\s*$/;
const LIST_ITEM = /^\s*([-*+]|\d+[.)])\s+(.*)$/;
const QUOTE = /^\s*>\s?(.*)$/;
const FENCE = /^\s*(```+|~~~+)\s*([\w+-]*)\s*$/;

export function parseMarkdown(text: string): MarkdownBlock[] {
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  const blocks: MarkdownBlock[] = [];
  let paragraph: string[] = [];
  let list: { ordered: boolean; items: Line[] } | null = null;
  let quote: Line[] = [];

  const flushParagraph = (): void => {
    if (paragraph.length === 0) return;
    blocks.push({ kind: "paragraph", lines: paragraph.map(inline) });
    paragraph = [];
  };
  const flushList = (): void => {
    if (list === null) return;
    blocks.push({ kind: "list", ordered: list.ordered, items: list.items });
    list = null;
  };
  const flushQuote = (): void => {
    if (quote.length === 0) return;
    blocks.push({ kind: "quote", lines: quote });
    quote = [];
  };
  const flushAll = (): void => {
    flushParagraph();
    flushList();
    flushQuote();
  };

  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index] ?? "";

    const fence = FENCE.exec(line);
    if (fence !== null) {
      flushAll();
      const marker = fence[1] ?? "```";
      const language = fence[2] === "" ? undefined : fence[2];
      const body: string[] = [];
      index += 1;
      while (index < lines.length) {
        const candidate = lines[index] ?? "";
        if (candidate.trimStart().startsWith(marker.slice(0, 3))) break;
        body.push(candidate);
        index += 1;
      }
      blocks.push({ kind: "code", language, lines: body });
      continue;
    }

    if (line.trim() === "") {
      flushAll();
      continue;
    }

    const heading = HEADING.exec(line);
    if (heading !== null) {
      flushAll();
      blocks.push({
        kind: "heading",
        level: heading[1]?.length ?? 1,
        line: inline(heading[2] ?? ""),
      });
      continue;
    }

    if (RULE.test(line)) {
      flushAll();
      blocks.push({ kind: "rule" });
      continue;
    }

    const item = LIST_ITEM.exec(line);
    if (item !== null) {
      flushParagraph();
      flushQuote();
      const ordered = /\d/.test(item[1] ?? "");
      if (list === null || list.ordered !== ordered) {
        flushList();
        list = { ordered, items: [] };
      }
      list.items.push(inline(item[2] ?? ""));
      continue;
    }

    const quoted = QUOTE.exec(line);
    if (quoted !== null) {
      flushParagraph();
      flushList();
      quote.push(inline(quoted[1] ?? ""));
      continue;
    }

    flushList();
    flushQuote();
    paragraph.push(line);
  }

  flushAll();
  return blocks;
}

const INLINE = /`([^`]+)`|\*\*([^*]+)\*\*|__([^_]+)__|\*([^*]+)\*|_([^_]+)_/g;

/** Inline markdown: code, bold, italic. Unclosed markers stay literal. */
export function inline(text: string): Line {
  const spans: Span[] = [];
  let last = 0;
  let match: RegExpExecArray | null;
  INLINE.lastIndex = 0;
  while ((match = INLINE.exec(text)) !== null) {
    if (match.index > last) spans.push({ text: text.slice(last, match.index) });
    if (match[1] !== undefined) spans.push({ text: match[1], tone: "code" });
    else if (match[2] !== undefined || match[3] !== undefined)
      spans.push({ text: match[2] ?? match[3] ?? "", bold: true });
    else spans.push({ text: match[4] ?? match[5] ?? "", italic: true });
    last = match.index + match[0].length;
  }
  if (last < text.length) spans.push({ text: text.slice(last) });
  return spans.length === 0 ? [{ text }] : spans;
}
