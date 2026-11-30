import type { EditOp } from "../types";

export type ComposerView = {
  readonly text: string;
  readonly cursor: number;
};

export function applyEdit(view: ComposerView, op: EditOp): ComposerView {
  const text = view.text;
  const cursor = clamp(view.cursor, text.length);
  switch (op.kind) {
    case "insert":
      return {
        text: text.slice(0, cursor) + op.text + text.slice(cursor),
        cursor: cursor + op.text.length,
      };
    case "backspace": {
      const start = Math.max(0, cursor - 1);
      return { text: text.slice(0, start) + text.slice(cursor), cursor: start };
    }
    case "deleteForward":
      return {
        text: text.slice(0, cursor) + text.slice(cursor + 1),
        cursor,
      };
    case "deleteWordBackward": {
      const start = previousWordStart(text, cursor);
      return { text: text.slice(0, start) + text.slice(cursor), cursor: start };
    }
    case "deleteWordForward": {
      const end = nextWordEnd(text, cursor);
      return { text: text.slice(0, cursor) + text.slice(end), cursor };
    }
    case "killToEnd":
      return { text: text.slice(0, cursor), cursor };
    case "killToStart":
      return { text: text.slice(cursor), cursor: 0 };
    case "moveLeft":
      return { text, cursor: Math.max(0, cursor - 1) };
    case "moveRight":
      return { text, cursor: Math.min(text.length, cursor + 1) };
    case "moveWordLeft":
      return { text, cursor: previousWordStart(text, cursor) };
    case "moveWordRight":
      return { text, cursor: nextWordEnd(text, cursor) };
    case "moveHome":
      return { text, cursor: text.lastIndexOf("\n", cursor - 1) + 1 };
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

function clamp(value: number, max: number): number {
  return Math.max(0, Math.min(max, value));
}

function isWord(character: string | undefined): boolean {
  return character !== undefined && /[\p{L}\p{N}_]/u.test(character);
}

function previousWordStart(text: string, cursor: number): number {
  let index = cursor;
  while (index > 0 && !isWord(text[index - 1])) index -= 1;
  while (index > 0 && isWord(text[index - 1])) index -= 1;
  return index;
}

function nextWordEnd(text: string, cursor: number): number {
  let index = cursor;
  while (index < text.length && !isWord(text[index])) index += 1;
  while (index < text.length && isWord(text[index])) index += 1;
  return index;
}
