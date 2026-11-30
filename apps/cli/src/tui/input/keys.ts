import type { EditOp, InputEvent, KeyLike, UiIntent } from "../types";
import { normalizePaste } from "./edits";

const RAW_EDITS: readonly (readonly [RegExp, EditOp])[] = [
  [/\u001b\[(?:H|1~|7~)|\u001bOH/, { kind: "moveHome" }],
  [/\u001b\[(?:F|4~|8~)|\u001bOF/, { kind: "moveEnd" }],
  [/\u001b\[3~/, { kind: "deleteForward" }],
  [/\u001b\[3;5~/, { kind: "deleteWordForward" }],
  [/\u001b\[3;3~/, { kind: "deleteWordForward" }],
  [/\u001b\[1;5H/, { kind: "moveBufferStart" }],
  [/\u001b\[1;5F/, { kind: "moveBufferEnd" }],
  [/\u001b\[1;5D|\u001b\[1;3D/, { kind: "moveWordLeft" }],
  [/\u001b\[1;5C|\u001b\[1;3C/, { kind: "moveWordRight" }],
];

export function toInputEvent(
  input: string,
  key: KeyLike,
  now: number,
): InputEvent {
  const pasted = extractBracketedPaste(input);
  if (pasted !== null) return { kind: "paste", text: pasted, now };
  return { kind: "key", input, key, now };
}

export function intentForEvent(event: InputEvent): UiIntent {
  if (event.kind === "paste") {
    const text = normalizePaste(event.text);
    return text === ""
      ? { kind: "ignore" }
      : { kind: "edit", op: { kind: "insert", text } };
  }
  return decodeKey(event.input, event.key);
}

export function decodeKey(input: string, key: KeyLike): UiIntent {
  const raw = input ?? "";
  const lower = raw.toLowerCase();
  const pasted = extractBracketedPaste(raw);
  if (pasted !== null) {
    const text = normalizePaste(pasted);
    return text === ""
      ? { kind: "ignore" }
      : { kind: "edit", op: { kind: "insert", text } };
  }

  for (const [pattern, op] of RAW_EDITS) {
    if (pattern.test(raw)) return edit(op);
  }

  if (key.ctrl && lower === "c") return { kind: "interrupt" };
  if (key.ctrl && lower === "r") return { kind: "toggleReasoning" };
  if (key.ctrl && lower === "t") return { kind: "toggleToolCalls" };
  if (key.ctrl && lower === "a") return edit({ kind: "moveBufferStart" });
  if (key.ctrl && lower === "e") return edit({ kind: "moveBufferEnd" });
  if (key.ctrl && lower === "u") return edit({ kind: "killToStart" });
  if (key.ctrl && lower === "k") return edit({ kind: "killToEnd" });
  if (key.ctrl && lower === "w") return edit({ kind: "deleteWordBackward" });
  if (key.ctrl && lower === "d") return edit({ kind: "deleteForward" });
  if (key.ctrl && lower === "f") return edit({ kind: "moveRight" });
  if (key.ctrl && lower === "b") return edit({ kind: "moveLeft" });
  if (key.ctrl && lower === "p") return { kind: "history", direction: -1 };
  if (key.ctrl && lower === "n") return { kind: "history", direction: 1 };
  if (key.ctrl && lower === "g") return { kind: "dismissSlash" };
  if (key.ctrl && raw === "\\") return edit({ kind: "killToStart" });
  if (key.ctrl && raw === '"') return edit({ kind: "insert", text: '"' });
  if (key.ctrl && raw === "'") return edit({ kind: "insert", text: "'" });
  if (key.meta && lower === "g") return { kind: "dismissSlash" };
  if (key.meta && lower === "t") return { kind: "toggleToolCalls" };
  if (key.meta && lower === "r") return { kind: "toggleReasoning" };

  // Alt+Enter arrives as `ESC CR` in most terminals, as `ESC LF` in a few,
  // and as a kitty CSI-u sequence in others. Ctrl+Enter is a common fallback.
  if (key.return && (key.meta || key.ctrl)) {
    return edit({ kind: "insert", text: "\n" });
  }
  // Ink reports `ESC LF` as ctrl+meta+j, so treat that pair as a newline too.
  if (key.meta && raw === "\n") {
    return edit({ kind: "insert", text: "\n" });
  }
  if (key.ctrl && (lower === "j" || raw === "\n")) {
    return edit({ kind: "insert", text: "\n" });
  }
  if (key.return) return { kind: "submit" };
  if (key.ctrl && raw === "\u001b") return { kind: "clear" };
  if (key.escape) return { kind: "clear" };

  if (key.ctrl && key.leftArrow) return edit({ kind: "moveWordLeft" });
  if (key.ctrl && key.rightArrow) return edit({ kind: "moveWordRight" });
  if (key.meta && key.leftArrow) return edit({ kind: "moveWordLeft" });
  if (key.meta && key.rightArrow) return edit({ kind: "moveWordRight" });

  if (key.ctrl && key.backspace) return edit({ kind: "deleteWordBackward" });
  if (key.meta && key.backspace) return edit({ kind: "deleteWordBackward" });
  if (key.meta && lower === "b") return edit({ kind: "moveWordLeft" });
  if (key.meta && lower === "f") return edit({ kind: "moveWordRight" });
  if (key.meta && lower === "d") return edit({ kind: "deleteWordForward" });

  if (key.home) return edit({ kind: "moveHome" });
  if (key.end) return edit({ kind: "moveEnd" });
  if (key.delete) return edit({ kind: "deleteForward" });
  if (key.backspace) return edit({ kind: "backspace" });
  if (key.pageUp) return { kind: "scroll", direction: -1 };
  if (key.pageDown) return { kind: "scroll", direction: 1 };
  if (key.leftArrow) return edit({ kind: "moveLeft" });
  if (key.rightArrow) return edit({ kind: "moveRight" });
  if (key.upArrow) return { kind: "history", direction: -1 };
  if (key.downArrow) return { kind: "history", direction: 1 };

  if (key.tab && key.shift) return { kind: "history", direction: -1 };
  if (key.tab) return { kind: "complete" };
  if (key.ctrl && raw === " ") {
    return { kind: "complete" };
  }
  if (raw === "") return { kind: "ignore" };
  if (key.ctrl || key.meta) return { kind: "ignore" };
  return edit({ kind: "insert", text: raw });
}

function edit(op: EditOp): UiIntent {
  return { kind: "edit", op };
}

function extractBracketedPaste(input: string): string | null {
  const match = /\u001b\[200~([\s\S]*?)\u001b\[201~/.exec(input);
  return match?.[1] ?? null;
}
