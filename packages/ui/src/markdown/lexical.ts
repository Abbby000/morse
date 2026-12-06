import type { Span } from "../theme/tones";
import type { TableAlign } from "./types";

// ASCII punctuation that can be backslash-escaped (CommonMark).
const ESCAPABLE = new Set(`!"#$%&'()*+,-./:;<=>?@[\\]^_\`{|}~`.split(""));

export const FENCE_OPEN = /^ {0,3}(`{3,}|~{3,})(.*)$/;
export const ATX = /^ {0,3}(#{1,6})(?:[ \t]+(.*?))?[ \t]*$/;
export const ATX_CLOSE = /[ \t]+#+[ \t]*$/;
export const RULE = /^ {0,3}([-*_])(?:[ \t]*\1){2,}[ \t]*$/;
export const SETEXT_H1 = /^ {0,3}=+[ \t]*$/;
export const SETEXT_H2 = /^ {0,3}-+[ \t]*$/;
export const LIST_ITEM = /^ {0,3}([-*+]|(\d{1,9})[.)])([ \t]+(.*))?$/;
export const QUOTE = /^ {0,3}>[ \t]?(.*)$/;
export const REF_LABEL = /^ {0,3}\[([^\]]+)\]:[ \t]*(.*)$/;

const ANSI_STRIP =
  /(?:\u001b\][^\u0007\u001b]*(?:\u0007|\u001b\\)|\u001b\[[0-9;?]*[A-Za-z])/g;

export function normalize(text: string): string {
  return text.replace(/\r\n?/g, "\n").replace(ANSI_STRIP, "");
}

export function isEscapable(ch: string): boolean {
  return ESCAPABLE.has(ch);
}

export function unescapeMarkdown(text: string): string {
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

export function unescapeLinkDestination(text: string): string {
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

export function decodeEntity(entity: string): string | null {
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

export function spansToText(spans: readonly Span[]): string {
  return spans.map((span) => span.text).join("");
}

export function backtickRun(text: string, i: number, end: number): number {
  let n = 0;
  while (i + n < end && text[i + n] === "`") n += 1;
  return n;
}

export function splitRow(line: string): string[] {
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

export function parseDelimRow(line: string): TableAlign[] | null {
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

export function isTableStart(lines: readonly string[], index: number): boolean {
  const headerLine = lines[index];
  const delimLine = lines[index + 1];
  if (headerLine === undefined || delimLine === undefined) return false;
  if (headerLine.trim() === "" || !headerLine.includes("|")) return false;
  return parseDelimRow(delimLine) !== null;
}

export function isTableBlockStart(line: string): boolean {
  if (line.trim() === "") return true;
  if (FENCE_OPEN.test(line)) return true;
  if (ATX.test(line)) return true;
  if (RULE.test(line)) return true;
  if (QUOTE.test(line)) return true;
  if (LIST_ITEM.test(line)) return true;
  return false;
}

export function isParagraphContinuationBlockStart(line: string): boolean {
  // These can interrupt paragraph in our supported subset.
  return (
    FENCE_OPEN.test(line) ||
    ATX.test(line) ||
    RULE.test(line) ||
    QUOTE.test(line) ||
    isListStart(line)
  );
}

export function isListStart(line: string): boolean {
  const item = LIST_ITEM.exec(line);
  if (item === null) return false;
  // Empty list item cannot interrupt a paragraph.
  const content = item[4];
  if (content === undefined || content.trim() === "") return false;
  return true;
}

export function isBlockStart(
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
