import type { Line } from "../theme/tones";
import { parseInline } from "./inline";
import { extractRefDefs } from "./references";
import {
  ATX,
  ATX_CLOSE,
  FENCE_OPEN,
  LIST_ITEM,
  QUOTE,
  RULE,
  SETEXT_H1,
  SETEXT_H2,
  decodeEntity,
  isBlockStart,
  isEscapable,
  isTableBlockStart,
  isTableStart,
  normalize,
  parseDelimRow,
  splitRow,
} from "./lexical";
import type { LinkRefs, MarkdownBlock, MarkdownParseOptions } from "./types";

function stripFenceIndent(line: string, indent: number): string {
  let i = 0;
  while (i < indent && i < line.length && line[i] === " ") i += 1;
  return line.slice(i);
}

function decodeFenceInfo(info: string): string {
  const trimmed = info.trim();
  if (trimmed === "") return "";
  const raw = trimmed.split(/[ \t]+/)[0] ?? "";
  let out = "";
  for (let i = 0; i < raw.length; i += 1) {
    const ch = raw[i] ?? "";
    if (ch === "\\" && i + 1 < raw.length && isEscapable(raw[i + 1] ?? "")) {
      out += raw[i + 1] ?? "";
      i += 1;
      continue;
    }
    if (ch === "&") {
      const semi = raw.indexOf(";", i + 1);
      if (semi !== -1) {
        const ent = decodeEntity(raw.slice(i, semi + 1));
        if (ent !== null) {
          out += ent;
          i = semi;
          continue;
        }
      }
    }
    out += ch;
  }
  return out;
}

/** Parse a complete document. Unclosed constructs stay literal (CommonMark). */
export function parseMarkdown(
  text: string,
  options: MarkdownParseOptions = {},
): MarkdownBlock[] {
  const streaming = options.streaming === true;
  const { refs, lines } = extractRefDefs(normalize(text).split("\n"));
  const blocks: MarkdownBlock[] = [];
  let paragraph: string[] = [];
  let list: {
    ordered: boolean;
    orderedStart: number;
    items: string[];
    key: string;
  } | null = null;
  let quote: string[] = [];

  const flushParagraph = (): void => {
    if (paragraph.length === 0) return;
    blocks.push({
      kind: "paragraph",
      lines: paragraph.map((line) => parseInline(line, refs, streaming)),
    });
    paragraph = [];
  };
  const flushList = (): void => {
    if (list === null) return;
    const block: MarkdownBlock = list.ordered
      ? {
          kind: "list",
          ordered: true,
          orderedStart: list.orderedStart,
          items: list.items.map((item) => parseInline(item, refs, streaming)),
        }
      : {
          kind: "list",
          ordered: false,
          items: list.items.map((item) => parseInline(item, refs, streaming)),
        };
    blocks.push(block);
    list = null;
  };
  const flushQuote = (): void => {
    if (quote.length === 0) return;
    blocks.push({
      kind: "quote",
      lines: quote.map((line) => parseInline(line, refs, streaming)),
    });
    quote = [];
  };
  const flushAll = (): void => {
    flushParagraph();
    flushList();
    flushQuote();
  };

  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index] ?? "";

    // Fenced code block.
    const fence = FENCE_OPEN.exec(line);
    if (fence !== null) {
      const marker = fence[1] ?? "```";
      const info = fence[2] ?? "";
      // Backtick fences cannot contain backticks in the info string.
      if (!(marker.startsWith("`") && info.includes("`"))) {
        flushAll();
        const indent = line.match(/^ {0,3}/)?.[0].length ?? 0;
        const body: string[] = [];
        index += 1;
        const closeRe = new RegExp(
          `^ {0,3}${marker[0] === "`" ? "`" : "~"}{${marker.length},}[ \\t]*$`,
        );
        while (index < lines.length) {
          const candidate = lines[index] ?? "";
          if (closeRe.test(candidate)) break;
          body.push(stripFenceIndent(candidate, indent));
          index += 1;
        }
        while (body.length > 0 && (body.at(-1) ?? "").trim() === "") body.pop();
        const language = decodeFenceInfo(info);
        blocks.push({
          kind: "code",
          language: language === "" ? undefined : language,
          lines: body,
        });
        continue;
      }
    }

    if (line.trim() === "") {
      if (list !== null) {
        // Blank line may separate list items; keep list if next item continues same list.
        let j = index + 1;
        while (j < lines.length && (lines[j] ?? "").trim() === "") j += 1;
        const next = lines[j];
        if (next !== undefined) {
          const nextItem = LIST_ITEM.exec(next);
          if (nextItem !== null) {
            const nextOrdered = nextItem[2] !== undefined;
            const nextDelim = nextOrdered
              ? nextItem[1]?.endsWith(")")
                ? ")"
                : "."
              : "";
            const nextKey = nextOrdered
              ? `o:${nextDelim}`
              : `u:${(nextItem[1] ?? "")[0] ?? ""}`;
            if (nextKey === list.key) {
              continue;
            }
          }
        }
      }
      flushAll();
      continue;
    }

    // Setext heading: paragraph lines then === or ---
    if (paragraph.length > 0 && quote.length === 0 && list === null) {
      if (SETEXT_H1.test(line) || SETEXT_H2.test(line)) {
        const text = paragraph.join("\n");
        paragraph = [];
        const level = SETEXT_H1.test(line) ? 1 : 2;
        blocks.push({
          kind: "heading",
          level,
          line: parseInline(text, refs, streaming),
        });
        continue;
      }
    }

    const atx = ATX.exec(line);
    if (atx !== null) {
      flushAll();
      let body = atx[2] ?? "";
      // strip optional closing sequence only if preceded by space/tab or empty
      const stripped = body.replace(ATX_CLOSE, "");
      if (stripped === "" || /[ \t]$/.test(stripped) || body !== stripped)
        body = stripped;
      blocks.push({
        kind: "heading",
        level: atx[1]?.length ?? 1,
        line: parseInline(body.trim(), refs, streaming),
      });
      continue;
    }

    if (RULE.test(line)) {
      flushAll();
      blocks.push({ kind: "rule" });
      continue;
    }

    // GFM table: header row + delimiter row.
    const table = tryParseTable(lines, index, refs, streaming);
    if (table !== null) {
      flushAll();
      blocks.push(table.block);
      index = table.nextIndex;
      continue;
    }

    const item = LIST_ITEM.exec(line);
    if (item !== null) {
      const content = item[4];
      const emptyItem = content === undefined || content.trim() === "";
      if (emptyItem && paragraph.length > 0) {
        paragraph.push(line);
        continue;
      }
      flushParagraph();
      flushQuote();
      const ordered = item[2] !== undefined;
      const orderedStart = ordered ? Number(item[2]) : 0;
      const markerChar = (item[1] ?? "")[0] ?? "";
      const delim = ordered ? (item[1]?.endsWith(")") ? ")" : ".") : "";
      const key = ordered ? `o:${delim}` : `u:${markerChar}`;
      if (list === null || list.key !== key) {
        flushList();
        list = { ordered, orderedStart, items: [], key };
      }
      list.items.push(content ?? "");
      continue;
    }

    // Lazy list-item continuation: append to the open item if not a block start.
    if (list !== null && line.trim() !== "") {
      if (
        !isBlockStart(lines, index, false) &&
        !RULE.test(line) &&
        !ATX.test(line) &&
        !FENCE_OPEN.test(line) &&
        !QUOTE.test(line) &&
        !LIST_ITEM.test(line) &&
        !isTableStart(lines, index)
      ) {
        const last = list.items[list.items.length - 1];
        if (last !== undefined) {
          list.items[list.items.length - 1] = `${last} ${line.trim()}`;
          continue;
        }
      }
    }

    const quoted = QUOTE.exec(line);
    if (quoted !== null) {
      flushParagraph();
      flushList();
      quote.push(quoted[1] ?? "");
      continue;
    }

    // Lazy quote continuation.
    if (quote.length > 0 && line.trim() !== "") {
      quote.push(line);
      continue;
    }

    flushList();
    flushQuote();
    paragraph.push(line);
  }

  flushAll();
  return blocks;
}

/** Streaming frame: same parser, with open constructs closed at EOF. */
export function parseMarkdownStreaming(text: string): MarkdownBlock[] {
  return parseMarkdown(text, { streaming: true });
}

function tryParseTable(
  lines: readonly string[],
  index: number,
  refs: LinkRefs,
  streaming: boolean,
): { block: MarkdownBlock; nextIndex: number } | null {
  const headerLine = lines[index];
  const delimLine = lines[index + 1];
  if (headerLine === undefined || delimLine === undefined) return null;
  if (headerLine.trim() === "" || !headerLine.includes("|")) return null;
  const align = parseDelimRow(delimLine);
  if (align === null) return null;
  const headerCells = splitRow(headerLine);
  if (headerCells.length !== align.length) return null;
  const header = headerCells.map((cell) => parseInline(cell, refs, streaming));
  const rows: Line[][] = [];
  let cursor = index + 2;
  while (cursor < lines.length) {
    const rowLine = lines[cursor];
    if (
      rowLine === undefined ||
      rowLine.trim() === "" ||
      !rowLine.includes("|")
    )
      break;
    if (isTableBlockStart(rowLine)) break;
    const rawCells = splitRow(rowLine);
    const cells = rawCells.map((cell) => parseInline(cell, refs, streaming));
    while (cells.length < align.length) cells.push([{ text: "" }]);
    rows.push(cells.slice(0, align.length));
    cursor += 1;
  }
  return {
    block: { kind: "table", header, align, rows },
    nextIndex: cursor - 1,
  };
}
