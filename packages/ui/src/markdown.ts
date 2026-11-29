/**
 * CommonMark-safe markdown into renderer-neutral blocks and spans.
 *
 * A terminal maps a span to ANSI, a browser to a CSS class. Nothing here
 * knows which one is asking. The parser is pure and total: any string parses
 * without throwing, and a `streaming` frame never emits a half-open marker as
 * literal text while a construct is still being typed.
 */
import type { Line, Span } from "./tones";

export type TableAlign = "left" | "center" | "right" | null;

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
      readonly orderedStart?: number;
      readonly items: readonly Line[];
    }
  | { readonly kind: "quote"; readonly lines: readonly Line[] }
  | { readonly kind: "rule" }
  | {
      readonly kind: "table";
      readonly header: readonly Line[];
      readonly align: readonly TableAlign[];
      readonly rows: readonly (readonly Line[])[];
    };

export type MarkdownParseOptions = {
  /** Streaming frame: close any construct left open at EOF instead of emitting raw markers. */
  readonly streaming?: boolean;
};

type LinkRef = { readonly href: string; readonly title?: string };
type LinkRefs = ReadonlyMap<string, LinkRef>;

// ASCII punctuation that can be backslash-escaped (CommonMark).
const ESCAPABLE = new Set(`!"#$%&'()*+,-./:;<=>?@[\\]^_\`{|}~`.split(""));

const FENCE_OPEN = /^ {0,3}(`{3,}|~{3,})(.*)$/;
const ATX = /^ {0,3}(#{1,6})(?:[ \t]+(.*?))?[ \t]*$/;
const ATX_CLOSE = /[ \t]+#+[ \t]*$/;
const RULE = /^ {0,3}([-*_])(?:[ \t]*\1){2,}[ \t]*$/;
const SETEXT_H1 = /^ {0,3}=+[ \t]*$/;
const SETEXT_H2 = /^ {0,3}-+[ \t]*$/;
const LIST_ITEM = /^ {0,3}([-*+]|(\d{1,9})[.)])([ \t]+(.*))?$/;
const QUOTE = /^ {0,3}>[ \t]?(.*)$/;
const REF_LABEL = /^ {0,3}\[([^\]]+)\]:[ \t]*(.*)$/;
const ANSI_STRIP =
  /(?:\u001b\][^\u0007\u001b]*(?:\u0007|\u001b\\)|\u001b\[[0-9;?]*[A-Za-z])/g;

function normalize(text: string): string {
  return text.replace(/\r\n?/g, "\n").replace(ANSI_STRIP, "");
}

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

function isEscapable(ch: string): boolean {
  return ESCAPABLE.has(ch);
}

function unescapeMarkdown(text: string): string {
  let out = "";
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i] ?? "";
    if (ch === "\\" && i + 1 < text.length && isEscapable(text[i + 1] ?? "")) {
      out += text[i + 1] ?? "";
      i += 1;
      continue;
    }
    out += ch;
  }
  return out;
}

function unescapeLinkDestination(text: string): string {
  let out = "";
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i] ?? "";
    if (ch === "\\" && i + 1 < text.length && isEscapable(text[i + 1] ?? "")) {
      out += text[i + 1] ?? "";
      i += 1;
      continue;
    }
    if (ch === "&") {
      const semi = text.indexOf(";", i + 1);
      if (semi !== -1) {
        const entity = decodeEntity(text.slice(i, semi + 1));
        if (entity !== null) {
          out += entity;
          i = semi;
          continue;
        }
      }
    }
    out += ch;
  }
  return out;
}

const NAMED_ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: "\u00A0",
  ouml: "ö",
  Ouml: "Ö",
  auml: "ä",
  Auml: "Ä",
  uuml: "ü",
  Uuml: "Ü",
  szlig: "ß",
  eacute: "é",
  egrave: "è",
  ecirc: "ê",
  aacute: "á",
  agrave: "à",
  acirc: "â",
  iacute: "í",
  oacute: "ó",
  uacute: "ú",
  ntilde: "ñ",
  Ntilde: "Ñ",
  ccedil: "ç",
  Ccedil: "Ç",
};

function decodeEntity(entity: string): string | null {
  if (entity.startsWith("&#")) {
    const dec = /^&#([0-9]{1,7});$/.exec(entity);
    if (dec !== null) {
      const cp = Number(dec[1]);
      if (Number.isFinite(cp) && cp > 0 && cp <= 0x10ffff)
        return String.fromCodePoint(cp);
    }
    const hex = /^&#x([0-9a-fA-F]{1,6});$/.exec(entity);
    if (hex !== null) {
      const cp = Number.parseInt(hex[1] ?? "0", 16);
      if (Number.isFinite(cp) && cp > 0 && cp <= 0x10ffff)
        return String.fromCodePoint(cp);
    }
    return null;
  }
  const name = /^&([a-zA-Z][a-zA-Z0-9]{1,31});$/.exec(entity);
  if (name !== null) return NAMED_ENTITIES[name[1] ?? ""] ?? null;
  return null;
}

type RefDefResult = {
  readonly refs: Map<string, LinkRef>;
  readonly lines: string[];
};

function stripContainers(line: string): { text: string; prefixLen: number } {
  let text = line;
  let prefixLen = 0;
  for (;;) {
    const q = QUOTE.exec(text);
    if (q !== null) {
      const m = /^ {0,3}>[ \t]?/.exec(text);
      if (m) {
        prefixLen += m[0].length;
        text = text.slice(m[0].length);
        continue;
      }
    }
    const li = LIST_ITEM.exec(text);
    if (li !== null) {
      const marker = li[1] ?? "";
      const rest = li[3] ?? "";
      const content = li[4] ?? "";
      const sep = rest.slice(0, rest.length - content.length);
      const consumed =
        (text.match(/^ {0,3}/)?.[0].length ?? 0) + marker.length + sep.length;
      prefixLen += consumed;
      text = text.slice(consumed);
      continue;
    }
    break;
  }
  return { text, prefixLen };
}

function extractRefDefs(lines: string[]): RefDefResult {
  const refs = new Map<string, LinkRef>();
  const removed = new Set<number>();
  let inFence: { marker: string } | null = null;
  let paragraphOpen = false;

  const isBlank = (i: number): boolean => (lines[i] ?? "").trim() === "";

  for (let i = 0; i < lines.length; i += 1) {
    if (removed.has(i)) continue;
    const line = lines[i] ?? "";
    const fence: RegExpExecArray | null = !inFence
      ? FENCE_OPEN.exec(line)
      : null;
    if (!inFence && fence !== null) {
      const marker: string = fence[1] ?? "```";
      const info = fence[2] ?? "";
      if (!(marker.startsWith("`") && info.includes("`"))) {
        inFence = { marker };
        paragraphOpen = false;
        continue;
      }
    }
    if (inFence) {
      const closeRe = new RegExp(
        `^ {0,3}${inFence.marker[0] === "`" ? "`" : "~"}{${inFence.marker.length},}[ \\t]*$`,
      );
      if (closeRe.test(line)) inFence = null;
      continue;
    }

    if (isBlank(i)) {
      paragraphOpen = false;
      continue;
    }

    const ref = parseRefDefAt(lines, i);
    if (ref !== null) {
      if (paragraphOpen) {
        paragraphOpen = true;
        i = ref.next - 1;
        continue;
      }
      const id = ref.label.trim().toLowerCase();
      if (!refs.has(id)) refs.set(id, ref.ref);
      for (let j = i; j < ref.next; j += 1) removed.add(j);
      i = ref.next - 1;
      paragraphOpen = false;
      continue;
    }

    const stripped = stripContainers(line);
    if (stripped.prefixLen > 0) {
      const innerLines = lines.map((l, idx) => (idx === i ? stripped.text : l));
      const probe = parseRefDefAt(innerLines, i);
      if (probe !== null) {
        let ok = true;
        for (let j = i + 1; j < probe.next; j += 1) {
          const l = lines[j] ?? "";
          if (l.startsWith(" ".repeat(stripped.prefixLen)))
            innerLines[j] = l.slice(stripped.prefixLen);
          else if (l.startsWith("\t")) innerLines[j] = l.slice(1);
          else if (QUOTE.exec(line) !== null && QUOTE.exec(l) !== null) {
            const qm = /^ {0,3}>[ \t]?/.exec(l);
            innerLines[j] = l.slice(qm?.[0].length ?? 0);
          } else {
            ok = false;
            break;
          }
        }
        if (ok) {
          const ref3 = parseRefDefAt(innerLines, i);
          if (ref3 !== null) {
            const id = ref3.label.trim().toLowerCase();
            if (!refs.has(id)) refs.set(id, ref3.ref);
            for (let j = i; j < ref3.next; j += 1) removed.add(j);
            i = ref3.next - 1;
            paragraphOpen = false;
            continue;
          }
        }
      }
    }

    if (isBlockStart(lines, i, paragraphOpen)) {
      paragraphOpen = !isParagraphContinuationBlockStart(line);
    } else {
      paragraphOpen = true;
    }
  }

  return { refs, lines: lines.filter((_, i) => !removed.has(i)) };
}

type ParsedRefDef = {
  readonly label: string;
  readonly ref: LinkRef;
  readonly next: number;
};

function parseRefDefAt(
  lines: readonly string[],
  index: number,
): ParsedRefDef | null {
  const line = lines[index] ?? "";
  const m = REF_LABEL.exec(line);
  if (m === null) return null;
  const label = m[1] ?? "";
  if (label.trim() === "") return null;
  let rest = m[2] ?? "";
  let i = index;

  // destination may be on next line
  if (rest.trim() === "") {
    i += 1;
    if (i >= lines.length) return null;
    rest = lines[i] ?? "";
  }

  const destParsed = parseRefDestination(rest);
  if (destParsed === null) return null;
  let after = destParsed.rest;
  let title: string | undefined = destParsed.title;
  let next = i + 1;

  if (title === undefined) {
    const titleOnSame = parseRefTitle(after);
    if (titleOnSame !== null) {
      if (titleOnSame.rest.trim() !== "") return null;
      title = titleOnSame.title;
      after = "";
    } else if (after.trim() === "") {
      // optional title on next line
      const ni = i + 1;
      if (ni < lines.length) {
        const t = parseRefTitle(lines[ni] ?? "");
        if (t !== null && t.rest.trim() === "") {
          title = t.title;
          next = ni + 1;
        }
      }
    } else {
      return null;
    }
  } else if (after.trim() !== "") {
    return null;
  }

  return {
    label,
    ref:
      title === undefined
        ? { href: destParsed.href }
        : { href: destParsed.href, title },
    next,
  };
}

function parseRefDestination(
  text: string,
): { href: string; rest: string; title?: string } | null {
  let i = 0;
  while (i < text.length && /[ \t]/.test(text[i] ?? "")) i += 1;
  if (i >= text.length) return null;
  let href = "";
  if (text[i] === "<") {
    i += 1;
    while (i < text.length) {
      const ch = text[i] ?? "";
      if (ch === ">") {
        i += 1;
        return { href, rest: text.slice(i) };
      }
      if (ch === "<" || ch === "\n" || ch === "\r") return null;
      if (
        ch === "\\" &&
        i + 1 < text.length &&
        isEscapable(text[i + 1] ?? "")
      ) {
        href += text[i + 1] ?? "";
        i += 2;
        continue;
      }
      href += ch;
      i += 1;
    }
    return null;
  }

  let depth = 0;
  while (i < text.length) {
    const ch = text[i] ?? "";
    if (ch === "" || /\s/.test(ch)) break;
    if (ch === "\\") {
      if (i + 1 < text.length && isEscapable(text[i + 1] ?? "")) {
        href += text[i + 1] ?? "";
        i += 2;
        continue;
      }
      href += ch;
      i += 1;
      continue;
    }
    if (ch === "(") {
      depth += 1;
      href += ch;
      i += 1;
      continue;
    }
    if (ch === ")") {
      if (depth === 0) break;
      depth -= 1;
      href += ch;
      i += 1;
      continue;
    }
    href += ch;
    i += 1;
  }
  if (href === "") return null;
  return { href, rest: text.slice(i) };
}

function parseRefTitle(text: string): { title: string; rest: string } | null {
  let i = 0;
  while (i < text.length && /[ \t]/.test(text[i] ?? "")) i += 1;
  const delim = text[i] ?? "";
  if (delim !== '"' && delim !== "'" && delim !== "(") return null;
  const close = delim === "(" ? ")" : delim;
  i += 1;
  let title = "";
  while (i < text.length) {
    const ch = text[i] ?? "";
    if (ch === close) {
      i += 1;
      return { title, rest: text.slice(i) };
    }
    if (ch === "\\" && i + 1 < text.length && isEscapable(text[i + 1] ?? "")) {
      title += text[i + 1] ?? "";
      i += 2;
      continue;
    }
    title += ch;
    i += 1;
  }
  return null;
}

function isParagraphContinuationBlockStart(line: string): boolean {
  // These can interrupt paragraph in our supported subset.
  return (
    FENCE_OPEN.test(line) ||
    ATX.test(line) ||
    RULE.test(line) ||
    QUOTE.test(line) ||
    isListStart(line)
  );
}

function isListStart(line: string): boolean {
  const item = LIST_ITEM.exec(line);
  if (item === null) return false;
  // Empty list item cannot interrupt a paragraph.
  const content = item[4];
  if (content === undefined || content.trim() === "") return false;
  return true;
}

function isBlockStart(
  lines: readonly string[],
  index: number,
  paragraphOpen: boolean,
): boolean {
  const line = lines[index] ?? "";
  if (FENCE_OPEN.test(line)) {
    const marker = FENCE_OPEN.exec(line)?.[1] ?? "```";
    const info = FENCE_OPEN.exec(line)?.[2] ?? "";
    if (marker.startsWith("`") && info.includes("`")) return false;
    return true;
  }
  if (ATX.test(line)) return true;
  if (RULE.test(line) && !(paragraphOpen && SETEXT_H2.test(line))) return true;
  if (QUOTE.test(line)) return true;
  if (isListStart(line)) return true;
  if (isTableStart(lines, index)) return true;
  if (paragraphOpen && (SETEXT_H1.test(line) || SETEXT_H2.test(line)))
    return true;
  return false;
}

function isTableStart(lines: readonly string[], index: number): boolean {
  const headerLine = lines[index];
  const delimLine = lines[index + 1];
  if (headerLine === undefined || delimLine === undefined) return false;
  if (headerLine.trim() === "" || !headerLine.includes("|")) return false;
  return parseDelimRow(delimLine) !== null;
}

function isTableBlockStart(line: string): boolean {
  if (line.trim() === "") return true;
  if (FENCE_OPEN.test(line)) return true;
  if (ATX.test(line)) return true;
  if (RULE.test(line)) return true;
  if (QUOTE.test(line)) return true;
  if (LIST_ITEM.test(line)) return true;
  return false;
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

function parseDelimRow(line: string): TableAlign[] | null {
  if (!line.includes("|")) return null;
  const cells = splitRow(line);
  if (cells.length === 0) return null;
  const align: TableAlign[] = [];
  for (const cellRaw of cells) {
    const cell = cellRaw.trim();
    if (!/^:?-{1,}:?$/.test(cell)) return null;
    const left = cell.startsWith(":");
    const right = cell.endsWith(":");
    align.push(
      left && right ? "center" : right ? "right" : left ? "left" : null,
    );
  }
  return align;
}

function splitRow(line: string): string[] {
  let s = line.trim();
  if (s.startsWith("|")) s = s.slice(1);
  let trimEnd = s.length;
  if (trimEnd > 0 && s[trimEnd - 1] === "|") {
    let bs = 0;
    let k = trimEnd - 2;
    while (k >= 0 && s[k] === "\\") {
      bs += 1;
      k -= 1;
    }
    if (bs % 2 === 0) trimEnd -= 1;
  }
  s = s.slice(0, trimEnd);

  const cells: string[] = [];
  let current = "";
  for (let i = 0; i < s.length; i += 1) {
    const ch = s[i] ?? "";
    if (ch === "\\") {
      current += ch;
      if (i + 1 < s.length) {
        current += s[i + 1] ?? "";
        i += 1;
      }
      continue;
    }
    if (ch === "|") {
      cells.push(current.trim());
      current = "";
      continue;
    }
    current += ch;
  }
  cells.push(current.trim());
  return cells;
}

// ---------------------------------------------------------------------------
// Inline parsing
// ---------------------------------------------------------------------------

/** Parse inline markdown in one line. */
export function inline(text: string): Line {
  return parseInline(text, new Map(), false, true);
}

function parseInline(
  text: string,
  refs: LinkRefs,
  streaming: boolean,
  strict = false,
): Span[] {
  return scanInline(text, 0, text.length, refs, streaming, strict, 0);
}

const MAX_INLINE_DEPTH = 16;

function scanInline(
  text: string,
  start: number,
  end: number,
  refs: LinkRefs,
  streaming: boolean,
  strict: boolean,
  depth: number,
): Span[] {
  const spans: Span[] = [];
  let literal = "";
  let i = start;

  const pushLiteral = (): void => {
    if (literal.length > 0) {
      spans.push({ text: literal });
      literal = "";
    }
  };

  while (i < end) {
    const ch = text[i] ?? "";

    // Backslash escape.
    if (ch === "\\" && i + 1 < end && ESCAPABLE.has(text[i + 1] ?? "")) {
      literal += text[i + 1] ?? "";
      i += 2;
      continue;
    }

    // Code span: matching backtick run.
    if (ch === "`") {
      const run = backtickRun(text, i, end);
      const close = findCodeClose(text, i + run, end, run);
      if (close !== null) {
        pushLiteral();
        let code = text.slice(i + run, close).replace(/\n/g, " ");
        if (
          code.length >= 2 &&
          code.startsWith(" ") &&
          code.endsWith(" ") &&
          code.trim() !== ""
        ) {
          code = code.slice(1, -1);
        }
        spans.push({ text: code, tone: "code" });
        i = close + run;
        continue;
      }
      {
        let code = text.slice(i + run, end).replace(/\n/g, " ");
        pushLiteral();
        if (code !== "") spans.push({ text: code, tone: "code" });
        i = end;
        continue;
      }
    }

    // Images and links.
    if (ch === "!" && text[i + 1] === "[") {
      const link = matchLink(text, i + 1, end, refs);
      if (link !== null) {
        pushLiteral();
        const inner = scanInline(
          link.label,
          0,
          link.label.length,
          refs,
          streaming,
          strict,
          depth + 1,
        );
        const alt = spansToText(inner);
        spans.push(linkSpan(alt, link, true));
        i = link.end;
        continue;
      }
      const refClose = findMatchingBracket(text, i + 1, end, "[", "]");
      if (refClose !== null) {
        const label = text.slice(i + 2, refClose);
        const after = refClose + 1;
        if (text[after] === "[") {
          const refEnd = text.indexOf("]", after + 1);
          if (refEnd !== -1 && refEnd < end) {
            const id = text
              .slice(after + 1, refEnd)
              .trim()
              .toLowerCase();
            const key = id === "" ? label.trim().toLowerCase() : id;
            const ref = refs.get(key);
            if (ref !== undefined) {
              pushLiteral();
              spans.push({
                text:
                  spansToText(
                    scanInline(
                      label,
                      0,
                      label.length,
                      refs,
                      streaming,
                      strict,
                      depth + 1,
                    ),
                  ) || label,
                href: ref.href,
                image: true,
                ...(ref.title ? { title: ref.title } : {}),
              });
              i = refEnd + 1;
              continue;
            }
          }
        } else if (text[after] !== "(") {
          const ref = refs.get(label.trim().toLowerCase());
          if (ref !== undefined) {
            pushLiteral();
            spans.push({
              text:
                spansToText(
                  scanInline(
                    label,
                    0,
                    label.length,
                    refs,
                    streaming,
                    strict,
                    depth + 1,
                  ),
                ) || label,
              href: ref.href,
              image: true,
              ...(ref.title ? { title: ref.title } : {}),
            });
            i = refClose + 1;
            continue;
          }
        }
      }
      const incomplete = incompleteLink(text, i + 1, end);
      if (incomplete !== null) {
        const label = text.slice(i + 2, incomplete.labelEnd);
        pushLiteral();
        for (const span of scanInline(
          label,
          0,
          label.length,
          refs,
          streaming,
          strict,
          depth + 1,
        ))
          spans.push(span);
        i = end;
        continue;
      }
    }
    if (ch === "[") {
      const link = matchLink(text, i, end, refs);
      if (link !== null) {
        pushLiteral();
        const inner = scanInline(
          link.label,
          0,
          link.label.length,
          refs,
          streaming,
          strict,
          depth + 1,
        );
        for (const span of inner.length === 0
          ? [{ text: link.label }]
          : inner) {
          spans.push(applyLink(span, link, false));
        }
        i = link.end;
        continue;
      }
      const refClose = findMatchingBracket(text, i, end, "[", "]");
      if (refClose !== null && refClose < end) {
        const label = text.slice(i + 1, refClose);
        const after = refClose + 1;
        if (text[after] === "[") {
          const refEnd = text.indexOf("]", after + 1);
          if (refEnd !== -1 && refEnd < end) {
            const id = text
              .slice(after + 1, refEnd)
              .trim()
              .toLowerCase();
            const key = id === "" ? label.trim().toLowerCase() : id;
            const ref = refs.get(key);
            if (ref !== undefined) {
              pushLiteral();
              const inner = scanInline(
                label,
                0,
                label.length,
                refs,
                streaming,
                strict,
                depth + 1,
              );
              for (const span of inner.length === 0
                ? [{ text: label }]
                : inner) {
                spans.push({
                  ...span,
                  href: ref.href,
                  ...(ref.title ? { title: ref.title } : {}),
                });
              }
              i = refEnd + 1;
              continue;
            }
          }
        } else if (text[after] !== "(") {
          const ref = refs.get(label.trim().toLowerCase());
          if (ref !== undefined) {
            pushLiteral();
            const inner = scanInline(
              label,
              0,
              label.length,
              refs,
              streaming,
              strict,
              depth + 1,
            );
            for (const span of inner.length === 0 ? [{ text: label }] : inner) {
              spans.push({
                ...span,
                href: ref.href,
                ...(ref.title ? { title: ref.title } : {}),
              });
            }
            i = refClose + 1;
            continue;
          }
        }
      }
      const incomplete = incompleteLink(text, i, end);
      if (incomplete !== null) {
        const label = text.slice(i + 1, incomplete.labelEnd);
        pushLiteral();
        for (const span of scanInline(
          label,
          0,
          label.length,
          refs,
          streaming,
          strict,
          depth + 1,
        ))
          spans.push(span);
        i = end;
        continue;
      }
    }

    // Autolink <scheme:...> or <email>.
    if (ch === "<") {
      const close = text.indexOf(">", i + 1);
      if (close !== -1 && close < end) {
        const inside = text.slice(i + 1, close);
        if (/^[a-zA-Z][a-zA-Z0-9+.-]{1,31}:[^\s<>]*$/.test(inside)) {
          pushLiteral();
          spans.push({ text: inside, href: inside });
          i = close + 1;
          continue;
        }
        if (
          /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)*$/.test(
            inside,
          )
        ) {
          pushLiteral();
          spans.push({ text: inside, href: `mailto:${inside}` });
          i = close + 1;
          continue;
        }
      }
    }

    // Emphasis: ** __ * _ ~~
    if (depth < MAX_INLINE_DEPTH) {
      const emphasis = matchEmphasis(text, i, end, strict);
      if (emphasis !== null) {
        pushLiteral();
        const openerLen =
          emphasis.kind === "bold"
            ? 2
            : emphasis.kind === "strikethrough"
              ? 2
              : 1;
        const openPos = emphasis.contentStart - openerLen;
        if (openPos > i) literal += text.slice(i, openPos);
        const inner = scanInline(
          text.slice(emphasis.contentStart, emphasis.contentEnd),
          0,
          emphasis.contentEnd - emphasis.contentStart,
          refs,
          streaming,
          strict,
          depth + 1,
        );
        for (const span of inner)
          spans.push(applyEmphasis(span, emphasis.kind));
        i = emphasis.end;
        continue;
      }
    }

    literal += ch;
    i += 1;
  }

  pushLiteral();
  return spans;
}

type EmphasisKind = "bold" | "italic" | "strikethrough";
type Emphasis = {
  readonly kind: EmphasisKind;
  readonly contentStart: number;
  readonly contentEnd: number;
  readonly end: number;
};

function isWhitespace(ch: string): boolean {
  return ch === " " || ch === "\t" || ch === "\n" || ch === "\r" || ch === "\f";
}

function isPunctuation(ch: string): boolean {
  return /[\p{P}\p{S}]/u.test(ch);
}

function leftFlanking(
  text: string,
  start: number,
  runLen: number,
  end: number,
): boolean {
  const next = start + runLen < end ? (text[start + runLen] ?? "") : "";
  return next !== "" && !isWhitespace(next);
}

function rightFlanking(
  text: string,
  start: number,
  runLen: number,
  end: number,
): boolean {
  const prev = start > 0 ? (text[start - 1] ?? "") : "";
  return prev !== "" && !isWhitespace(prev);
}

function canOpenEmphasis(
  ch: "*" | "_",
  text: string,
  start: number,
  runLen: number,
  end: number,
): boolean {
  if (!leftFlanking(text, start, runLen, end)) return false;
  if (ch === "*") return true;
  const prev = start > 0 ? (text[start - 1] ?? "") : "";
  return !rightFlanking(text, start, runLen, end) || isPunctuation(prev);
}

function canCloseEmphasis(
  ch: "*" | "_",
  text: string,
  start: number,
  runLen: number,
  end: number,
): boolean {
  if (!rightFlanking(text, start, runLen, end)) return false;
  if (ch === "*") return true;
  const next = start + runLen < end ? (text[start + runLen] ?? "") : "";
  return !leftFlanking(text, start, runLen, end) || isPunctuation(next);
}

function findEmphasisClose(
  text: string,
  from: number,
  end: number,
  ch: "*" | "_",
  markerLen: 1 | 2,
  openLen: number,
  openCanClose: boolean,
): number | null {
  let i = from;
  while (i < end) {
    const c = text[i] ?? "";
    if (c !== ch) {
      i += 1;
      continue;
    }
    if (isEscaped(text, i)) {
      i += 1;
      continue;
    }
    const runLen = delimRunLen(text, i, end, ch);
    if (canCloseEmphasis(ch, text, i, runLen, end)) {
      const closeCanOpen = canOpenEmphasis(ch, text, i, runLen, end);
      const ruleOfThree = openCanClose && closeCanOpen;
      if (
        !ruleOfThree ||
        (openLen + runLen) % 3 !== 0 ||
        (openLen % 3 === 0 && runLen % 3 === 0)
      ) {
        if (runLen >= markerLen) return i;
      }
    }
    i += runLen;
  }
  return null;
}

function delimRunLen(text: string, i: number, end: number, ch: string): number {
  let n = 0;
  while (i + n < end && text[i + n] === ch) n += 1;
  return n;
}

function matchEmphasis(
  text: string,
  i: number,
  end: number,
  strict: boolean,
): Emphasis | null {
  const ch = text[i] ?? "";
  if (ch === "~") {
    if (text[i + 1] !== "~") return null;
    const runLen = delimRunLen(text, i, end, "~");
    const markerLen = 2;
    const close = findSimpleClose(text, i + markerLen, end, "~~");
    if (close !== null && close > i + markerLen) {
      return {
        kind: "strikethrough",
        contentStart: i + markerLen,
        contentEnd: close,
        end: close + markerLen,
      };
    }
    if (
      runLen === 2 &&
      (!strict || findSimpleClose(text, i + markerLen, end, "~~") !== null)
    ) {
      return {
        kind: "strikethrough",
        contentStart: i + markerLen,
        contentEnd: end,
        end,
      };
    }
    return null;
  }

  if (ch !== "*" && ch !== "_") return null;
  const runLen = delimRunLen(text, i, end, ch);
  if (!canOpenEmphasis(ch, text, i, runLen, end)) return null;
  if (ch === "_") {
    const prev = i > 0 ? (text[i - 1] ?? "") : "";
    const next = i + runLen < end ? (text[i + runLen] ?? "") : "";
    if (isAlnum(prev) && isAlnum(next)) return null;
  }

  const openCanClose = canCloseEmphasis(ch, text, i, runLen, end);
  const tryLen: Array<1 | 2> = runLen >= 2 ? [2, 1] : [1];
  for (const markerLen of tryLen) {
    const close = findEmphasisClose(
      text,
      i + markerLen,
      end,
      ch,
      markerLen,
      runLen,
      openCanClose,
    );
    if (close !== null && close > i + markerLen) {
      const closeRun = delimRunLen(text, close, end, ch);
      if (runLen >= 3 && closeRun >= 3 && markerLen === 2) {
        return {
          kind: "italic",
          contentStart: i + 1,
          contentEnd: close + closeRun - 1,
          end: close + closeRun,
        };
      }
      if (runLen === 2 && closeRun === 1 && markerLen === 1) {
        return {
          kind: "italic",
          contentStart: i + 2,
          contentEnd: close,
          end: close + 1,
        };
      }
      if (runLen === 1 && closeRun === 2 && markerLen === 1) {
        return {
          kind: "italic",
          contentStart: i + 1,
          contentEnd: close,
          end: close + 1,
        };
      }

      return {
        kind: markerLen === 2 ? "bold" : "italic",
        contentStart: i + markerLen,
        contentEnd: close,
        end: close + markerLen,
      };
    }
  }

  {
    const prev = i > 0 ? (text[i - 1] ?? "") : "";
    if (ch === "_" && isAlnum(prev)) return null;
    if (ch === "_") {
      for (let j = i + runLen; j < end; j += 1) {
        if (text[j] !== "_") continue;
        if (isEscaped(text, j)) continue;
        const before = j > 0 ? (text[j - 1] ?? "") : "";
        const afterRun = delimRunLen(text, j, end, "_");
        const after = j + afterRun < end ? (text[j + afterRun] ?? "") : "";
        if (isAlnum(before) && isAlnum(after)) return null;
        j += afterRun - 1;
      }
      // Avoid auto-closing underscores in both modes when ambiguous; keeps convergence and intraword literals.
      return null;
    }
    if (strict && findSimpleClose(text, i + runLen, end, ch) === null) {
      return null;
    }
    for (const markerLen of tryLen) {
      return {
        kind: markerLen === 2 ? "bold" : "italic",
        contentStart: i + markerLen,
        contentEnd: end,
        end,
      };
    }
  }

  return null;
}

function findSimpleClose(
  text: string,
  from: number,
  end: number,
  marker: string,
): number | null {
  let i = from;
  while (i < end) {
    const idx = text.indexOf(marker, i);
    if (idx === -1 || idx + marker.length > end) return null;
    if (!isEscaped(text, idx)) return idx;
    i = idx + marker.length;
  }
  return null;
}

function isIntraword(
  text: string,
  openStart: number,
  openEnd: number,
): boolean {
  const before = openStart > 0 ? (text[openStart - 1] ?? "") : "";
  const after = text[openEnd] ?? "";
  return isAlnum(before) && isAlnum(after);
}

function isAlnum(ch: string): boolean {
  return ch !== "" && /[A-Za-z0-9]/.test(ch);
}

function findCloser(
  text: string,
  from: number,
  end: number,
  marker: string,
): number | null {
  let i = from;
  while (i < end) {
    const idx = text.indexOf(marker, i);
    if (idx === -1 || idx + marker.length > end) return null;
    // Not escaped.
    if (!isEscaped(text, idx)) {
      // Closer can't be empty content handled by caller. Don't match a closer
      // that's part of a longer run for single-char markers.
      if (marker.length === 1) {
        const next = text[idx + 1] ?? "";
        if (next === marker) {
          i = idx + 2;
          continue;
        }
      }
      return idx;
    }
    i = idx + marker.length;
  }
  return null;
}

function isEscaped(text: string, idx: number): boolean {
  let backslashes = 0;
  let i = idx - 1;
  while (i >= 0 && text[i] === "\\") {
    backslashes += 1;
    i -= 1;
  }
  return backslashes % 2 === 1;
}

function backtickRun(text: string, i: number, end: number): number {
  let n = 0;
  while (i + n < end && text[i + n] === "`") n += 1;
  return n;
}

function findCodeClose(
  text: string,
  from: number,
  end: number,
  run: number,
): number | null {
  const needle = "`".repeat(run);
  let i = from;
  while (i < end) {
    const idx = text.indexOf(needle, i);
    if (idx === -1 || idx + run > end) return null;
    // A matching run must not be part of a longer run.
    if (text[idx + run] !== "`" && text[idx - 1] !== "`") return idx;
    i = idx + run;
  }
  return null;
}

type MatchedLink = {
  readonly label: string;
  readonly href: string;
  readonly title?: string;
  readonly end: number;
};

function matchLink(
  text: string,
  openBracket: number,
  end: number,
  refs: LinkRefs,
): MatchedLink | null {
  const labelEnd = findMatchingBracket(text, openBracket, end, "[", "]");
  if (labelEnd === null) return null;
  const label = text.slice(openBracket + 1, labelEnd);
  // Nested link in label text invalidates outer link.
  if (containsLinkConstruct(label)) return null;
  const after = labelEnd + 1;
  if (text[after] === "(") {
    const closeParen = findMatchingBracket(text, after, end, "(", ")");
    if (closeParen !== null) {
      const inside = text.slice(after + 1, closeParen);
      const target = parseLinkTarget(inside);
      if (target !== null)
        return {
          label,
          href: target.href,
          ...(target.title ? { title: target.title } : {}),
          end: closeParen + 1,
        };
    }
  }
  if (text[after] === "[") {
    const refEnd = text.indexOf("]", after + 1);
    if (refEnd !== -1 && refEnd < end) {
      const id = text
        .slice(after + 1, refEnd)
        .trim()
        .toLowerCase();
      const key = id === "" ? label.trim().toLowerCase() : id;
      const ref = refs.get(key);
      if (ref !== undefined) {
        return {
          label,
          href: ref.href,
          ...(ref.title ? { title: ref.title } : {}),
          end: refEnd + 1,
        };
      }
    }
  }
  return null;
}

function incompleteLink(
  text: string,
  openBracket: number,
  end: number,
): { readonly labelEnd: number } | null {
  const close = findMatchingBracket(text, openBracket, end, "[", "]");
  if (close === null) return { labelEnd: end };
  const next = text[close + 1];
  if (
    next === "(" &&
    findMatchingBracket(text, close + 1, end, "(", ")") === null
  ) {
    return { labelEnd: close };
  }
  if (next === "[") {
    const refClose = text.indexOf("]", close + 2);
    if (refClose === -1 || refClose >= end) return { labelEnd: close };
  }
  return null;
}

function containsLinkConstruct(label: string): boolean {
  let i = 0;
  let code: string | null = null;
  while (i < label.length) {
    const ch = label[i] ?? "";
    if (ch === "\\") {
      i += 2;
      continue;
    }
    if (ch === "`") {
      const run = backtickRun(label, i, label.length);
      const tick = "`".repeat(run);
      if (code === null) code = tick;
      else if (code === tick) code = null;
      i += run;
      continue;
    }
    if (code !== null) {
      i += 1;
      continue;
    }
    if (ch === "[") {
      // image inside link label is allowed; link is not.
      if (i > 0 && label[i - 1] === "!") {
        i += 1;
        continue;
      }
      return true;
    }
    i += 1;
  }
  return false;
}

function findMatchingBracket(
  text: string,
  open: number,
  end: number,
  openCh: string,
  closeCh: string,
): number | null {
  let depth = 0;
  let i = open;
  while (i < end) {
    const ch = text[i] ?? "";
    if (ch === "\\") {
      i += 2;
      continue;
    }
    if (ch === openCh) depth += 1;
    else if (ch === closeCh) {
      depth -= 1;
      if (depth === 0) return i;
    }
    i += 1;
  }
  return null;
}

function parseLinkTarget(
  inside: string,
): { href: string; title?: string } | null {
  let i = 0;
  while (i < inside.length && /[ \t\n\r\f]/.test(inside[i] ?? "")) i += 1;
  let href = "";
  if (inside[i] === "<") {
    i += 1;
    while (i < inside.length) {
      const ch = inside[i] ?? "";
      if (ch === ">") {
        i += 1;
        break;
      }
      if (ch === "<" || ch === "\n" || ch === "\r") return null;
      if (
        ch === "\\" &&
        i + 1 < inside.length &&
        isEscapable(inside[i + 1] ?? "")
      ) {
        href += inside[i + 1] ?? "";
        i += 2;
        continue;
      }
      href += ch;
      i += 1;
    }
  } else {
    let depth = 0;
    while (i < inside.length) {
      const ch = inside[i] ?? "";
      if (/[ \t\n\r\f]/.test(ch)) break;
      if (
        ch === "\\" &&
        i + 1 < inside.length &&
        isEscapable(inside[i + 1] ?? "")
      ) {
        href += inside[i + 1] ?? "";
        i += 2;
        continue;
      }
      if (ch === "(") {
        depth += 1;
        href += ch;
        i += 1;
        continue;
      }
      if (ch === ")") {
        if (depth === 0) break;
        depth -= 1;
        href += ch;
        i += 1;
        continue;
      }
      href += ch;
      i += 1;
    }
  }

  let j = i;
  while (j < inside.length && /[ \t\n\r\f]/.test(inside[j] ?? "")) j += 1;
  if (j === inside.length) return { href: unescapeLinkDestination(href) };

  const delim = inside[j] ?? "";
  if (delim !== '"' && delim !== "'" && delim !== "(") return null;
  const close = delim === "(" ? ")" : delim;
  j += 1;
  let title = "";
  while (j < inside.length) {
    const ch = inside[j] ?? "";
    if (ch === close) {
      j += 1;
      break;
    }
    if (
      ch === "\\" &&
      j + 1 < inside.length &&
      isEscapable(inside[j + 1] ?? "")
    ) {
      title += inside[j + 1] ?? "";
      j += 2;
      continue;
    }
    if (delim === "(" && (ch === "(" || ch === ")")) return null;
    title += ch;
    j += 1;
  }
  while (j < inside.length && /[ \t\n\r\f]/.test(inside[j] ?? "")) j += 1;
  if (j !== inside.length) return null;
  return {
    href: unescapeLinkDestination(href),
    title: unescapeMarkdown(title),
  };
}

function unwrapAngle(s: string): string {
  return s.startsWith("<") && s.endsWith(">") ? s.slice(1, -1) : s;
}

function linkSpan(alt: string, link: MatchedLink, image: boolean): Span {
  const base: Span = image
    ? { text: alt, href: link.href, image: true }
    : { text: alt, href: link.href };
  return link.title ? { ...base, title: link.title } : base;
}

function applyLink(span: Span, link: MatchedLink, image: boolean): Span {
  if (span.href !== undefined || span.image) return span;
  const withHref = {
    ...span,
    href: link.href,
    ...(image ? { image: true } : {}),
  };
  return link.title ? { ...withHref, title: link.title } : withHref;
}

function applyEmphasis(span: Span, kind: EmphasisKind): Span {
  if (kind === "bold") return { ...span, bold: true };
  if (kind === "italic") return { ...span, italic: true };
  return { ...span, strikethrough: true };
}

function spansToText(spans: readonly Span[]): string {
  return spans.map((span) => span.text).join("");
}
