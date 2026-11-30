import { GLYPH } from "@morse/ui/glyphs";

export type ComposerLine = {
  readonly lead: string;
  readonly before: string;
  readonly at: string;
  readonly after: string;
  readonly tail: string;
};

export type ComposerView = {
  readonly lines: readonly ComposerLine[];
  readonly cursorLine: number;
};

export function windowLine(
  line: string,
  cursor: number,
  width: number,
): ComposerLine {
  const bounded = Math.min(Math.max(cursor, 0), line.length);
  const capacity = Math.max(1, width - 2);
  let start = 0;
  if (line.length > capacity) {
    start = Math.min(
      Math.max(0, bounded - Math.floor(capacity / 2)),
      line.length - capacity,
    );
  }
  const lead = start > 0 && width > 2 ? GLYPH.ellipsis : "";
  const room = Math.max(1, width - lead.length);
  const visibleRoom = room > 2 ? room - 1 : room;
  const end =
    line.length - start <= visibleRoom ? line.length : start + visibleRoom;
  const tail = end < line.length && room > 2 ? GLYPH.ellipsis : "";
  const visible = line.slice(start, end);
  const visibleCursor = Math.max(0, Math.min(visible.length, bounded - start));
  return {
    lead,
    before: visible.slice(0, visibleCursor),
    at: visible.slice(visibleCursor, visibleCursor + 1),
    after: visible.slice(visibleCursor + 1),
    tail,
  };
}

export function composerView(
  text: string,
  cursor: number,
  width: number,
): ComposerView {
  const lines = text.split("\n");
  const bounded = Math.min(Math.max(cursor, 0), text.length);
  let remaining = bounded;
  let cursorLine = 0;
  while (
    cursorLine < lines.length - 1 &&
    remaining > (lines[cursorLine] ?? "").length
  ) {
    remaining -= (lines[cursorLine] ?? "").length + 1;
    cursorLine += 1;
  }
  const cursorColumn = Math.min(remaining, (lines[cursorLine] ?? "").length);
  return {
    lines: lines.map((line, index) =>
      windowLine(line, index === cursorLine ? cursorColumn : 0, width),
    ),
    cursorLine,
  };
}
