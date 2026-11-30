import type { EditOp } from "../types";

export type ComposerView = {
  readonly text: string;
  readonly cursor: number;
};

const segmenter = new Intl.Segmenter(undefined, { granularity: "grapheme" });

/** UTF-16 offsets where grapheme clusters begin/end. Always includes 0 and length. */
function boundaries(text: string): number[] {
  const edges = new Set<number>([0, text.length]);
  for (const part of segmenter.segment(text)) edges.add(part.index);
  return [...edges].sort((a, b) => a - b);
}

function clamp(value: number, max: number): number {
  return Math.max(0, Math.min(max, value));
}

/** Snap a raw cursor onto the nearest earlier grapheme boundary. */
function floorBoundary(text: string, cursor: number): number {
  const pos = clamp(cursor, text.length);
  let result = 0;
  for (const edge of boundaries(text)) {
    if (edge > pos) break;
    result = edge;
  }
  return result;
}

function prevBoundary(text: string, cursor: number): number {
  const pos = floorBoundary(text, cursor);
  const edges = boundaries(text);
  let result = 0;
  for (const edge of edges) {
    if (edge >= pos) break;
    result = edge;
  }
  return result;
}

function nextBoundary(text: string, cursor: number): number {
  const pos = floorBoundary(text, cursor);
  for (const edge of boundaries(text)) {
    if (edge > pos) return edge;
  }
  return text.length;
}

export function applyEdit(view: ComposerView, op: EditOp): ComposerView {
  const text = view.text;
  const cursor = floorBoundary(text, view.cursor);
  switch (op.kind) {
    case "insert": {
      const next = text.slice(0, cursor) + op.text + text.slice(cursor);
      return {
        text: next,
        cursor: floorBoundary(next, cursor + op.text.length),
      };
    }
    case "backspace": {
      if (cursor === 0) return { text, cursor };
      const start = prevBoundary(text, cursor);
      const next = text.slice(0, start) + text.slice(cursor);
      return { text: next, cursor: floorBoundary(next, start) };
    }
    case "deleteForward": {
      if (cursor >= text.length) return { text, cursor };
      const end = nextBoundary(text, cursor);
      const next = text.slice(0, cursor) + text.slice(end);
      return { text: next, cursor: floorBoundary(next, cursor) };
    }
    case "deleteWordBackward": {
      const start = previousWordStart(text, cursor);
      const next = text.slice(0, start) + text.slice(cursor);
      return { text: next, cursor: floorBoundary(next, start) };
    }
    case "deleteWordForward": {
      const end = nextWordEnd(text, cursor);
      const next = text.slice(0, cursor) + text.slice(end);
      return { text: next, cursor: floorBoundary(next, cursor) };
    }
    case "killToEnd":
      return { text: text.slice(0, cursor), cursor };
    case "killToStart":
      return { text: text.slice(cursor), cursor: 0 };
    case "moveLeft":
      return { text, cursor: prevBoundary(text, cursor) };
    case "moveRight":
      return { text, cursor: nextBoundary(text, cursor) };
    case "moveWordLeft":
      return {
        text,
        cursor: floorBoundary(text, previousWordStart(text, cursor)),
      };
    case "moveWordRight":
      return { text, cursor: floorBoundary(text, nextWordEnd(text, cursor)) };
    case "moveHome": {
      if (cursor === 0) return { text, cursor: 0 };
      return { text, cursor: text.lastIndexOf("\n", cursor - 1) + 1 };
    }
    case "moveEnd": {
      const newline = text.indexOf("\n", cursor);
      return { text, cursor: newline === -1 ? text.length : newline };
    }
    case "moveBufferStart":
      return { text, cursor: 0 };
    case "moveBufferEnd":
      return { text, cursor: text.length };
  }
}

export function normalizePaste(text: string): string {
  return text
    .replace(/^\u001b\[200~/, "")
    .replace(/\u001b\[201~$/, "")
    .replace(/\r\n?/g, "\n")
    .replace(/\n$/, "");
}

function isWord(character: string | undefined): boolean {
  return character !== undefined && /[\p{L}\p{N}_]/u.test(character);
}

function previousWordStart(text: string, cursor: number): number {
  let index = cursor;
  while (index > 0 && !isWord(text[index - 1])) index -= 1;
  while (index > 0 && isWord(text[index - 1])) index -= 1;
  return floorBoundary(text, index);
}

function nextWordEnd(text: string, cursor: number): number {
  let index = cursor;
  while (index < text.length && !isWord(text[index])) index += 1;
  while (index < text.length && isWord(text[index])) index += 1;
  return floorBoundary(text, index);
}
