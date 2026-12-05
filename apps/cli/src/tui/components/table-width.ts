import { GLYPH } from "@morse/ui/glyphs";
import { type Line, type Span } from "@morse/ui/tones";
import stringWidth from "string-width";

/** Box overhead per column: two padding cells plus one border, plus the closing border. */
function boxTotal(fitted: readonly number[]): number {
  return fitted.reduce((sum, width) => sum + width, 0) + fitted.length * 3 + 1;
}

export function fitColumnWidths(
  widths: readonly number[],
  available: number,
): number[] {
  const fitted = widths.map((width) => Math.max(1, Math.floor(width)));
  if (fitted.length === 0) return fitted;
  let total = boxTotal(fitted);
  while (total > available) {
    const widest = fitted.indexOf(Math.max(...fitted));
    const current = fitted[widest] ?? 1;
    if (current === 1) break;
    fitted[widest] = current - 1;
    total -= 1;
  }
  return fitted;
}

const segmenter = new Intl.Segmenter(undefined, { granularity: "grapheme" });

function clipText(text: string, width: number): string {
  let out = "";
  let used = 0;
  for (const part of segmenter.segment(text)) {
    const size = stringWidth(part.segment);
    if (used + size > width) break;
    out += part.segment;
    used += size;
  }
  return out;
}

export function clipCell(cell: Line, width: number): Span[] {
  const out: Span[] = [];
  let used = 0;
  for (const span of cell) {
    const size = stringWidth(span.text);
    if (used + size <= width) {
      out.push(span);
      used += size;
      continue;
    }
    const room = width - used;
    if (room <= 0) break;
    const text = clipText(span.text, room - 1);
    if (text !== "") {
      out.push({ ...span, text });
      used += stringWidth(text);
    }
    out.push({ text: GLYPH.ellipsis });
    break;
  }
  return out;
}
