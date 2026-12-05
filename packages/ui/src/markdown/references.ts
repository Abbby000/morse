import {
  FENCE_OPEN,
  LIST_ITEM,
  QUOTE,
  REF_LABEL,
  isBlockStart,
  isEscapable,
  isParagraphContinuationBlockStart,
} from "./lexical";
import type { LinkRef, LinkRefs } from "./types";

type RefDefResult = {
  readonly refs: Map<string, LinkRef>;
  readonly lines: string[];
};

type ParsedRefDef = {
  readonly label: string;
  readonly ref: LinkRef;
  readonly next: number;
};

type RefDestination = { href: string; rest: string; title?: string };
type RefTitle = { title: string; rest: string };

function refKey(label: string): string {
  return label.trim().toLowerCase();
}

/** Whether a line uses a label as a reference link target. */
function lineUsesRef(line: string, label: string): boolean {
  const key = refKey(label);
  for (const match of line.matchAll(/!?\[([^\]]*)\](?:\[([^\]]*)\])?/g)) {
    const text = match[1] ?? "";
    const id = match[2];
    if (id === undefined) {
      if (refKey(text) === key) return true;
    } else if (refKey(id === "" ? text : id) === key) {
      return true;
    }
  }
  return false;
}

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

export function extractRefDefs(lines: string[]): RefDefResult {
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
        const previous = lines[i - 1] ?? "";
        if (previous.trim() !== "" && lineUsesRef(previous, ref.label)) {
          const id = refKey(ref.label);
          if (!refs.has(id)) refs.set(id, ref.ref);
          for (let j = i; j < ref.next; j += 1) removed.add(j);
        }
        paragraphOpen = true;
        i = ref.next - 1;
        continue;
      }
      const id = refKey(ref.label);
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
            const id = refKey(ref3.label);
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

function parseRefDestination(text: string): RefDestination | null {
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

function parseRefTitle(text: string): RefTitle | null {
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
