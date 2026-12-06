import type { Span } from "../theme/tones";
import {
  backtickRun,
  isEscapable,
  unescapeLinkDestination,
  unescapeMarkdown,
} from "./lexical";
import type { LinkRefs } from "./types";

export type MatchedLink = {
  readonly label: string;
  readonly href: string;
  readonly title?: string;
  readonly end: number;
};

export type IncompleteLink = { readonly labelEnd: number };

type LinkTarget = { href: string; title?: string };

export function matchLink(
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

export function incompleteLink(
  text: string,
  openBracket: number,
  end: number,
): IncompleteLink | null {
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

export function findMatchingBracket(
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

function parseLinkTarget(inside: string): LinkTarget | null {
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

export function linkSpan(alt: string, link: MatchedLink, image: boolean): Span {
  const base: Span = image
    ? { text: alt, href: link.href, image: true }
    : { text: alt, href: link.href };
  return link.title ? { ...base, title: link.title } : base;
}

export function applyLink(span: Span, link: MatchedLink, image: boolean): Span {
  if (span.href !== undefined || span.image) return span;
  const withHref = {
    ...span,
    href: link.href,
    ...(image ? { image: true } : {}),
  };
  return link.title ? { ...withHref, title: link.title } : withHref;
}
