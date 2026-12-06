import type { Span } from "../theme/tones";

export type EmphasisKind = "bold" | "italic" | "strikethrough";

export type Emphasis = {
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

export function matchEmphasis(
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

export function applyEmphasis(span: Span, kind: EmphasisKind): Span {
  if (kind === "bold") return { ...span, bold: true };
  if (kind === "italic") return { ...span, italic: true };
  return { ...span, strikethrough: true };
}
