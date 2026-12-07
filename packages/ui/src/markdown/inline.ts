import type { Line, Span } from "../theme/tones";
import { applyEmphasis, matchEmphasis } from "./emphasis";
import {
  applyLink,
  findMatchingBracket,
  incompleteLink,
  linkSpan,
  matchLink,
} from "./links";
import { backtickRun, isEscapable, spansToText } from "./lexical";
import type { LinkRefs } from "./types";

/** Parse inline markdown in one line. */
export function inline(text: string): Line {
  return parseInline(text, new Map(), false, true);
}

export function parseInline(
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
    if (ch === "\\" && i + 1 < end && isEscapable(text[i + 1] ?? "")) {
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
        const code = text.slice(i + run, end).replace(/\n/g, " ");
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
