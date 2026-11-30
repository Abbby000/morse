/**
 * Reads the tables of a TrueType font and reports the glyphs it is missing.
 *
 * A missing glyph renders as a tofu box, which silently ruins the layout, so
 * the doctor and the font gate share this parser instead of trusting the font.
 */
import { GLYPHS } from "@morse/ui/glyphs";

export type FontGlyph = { glyph: string; code: number; usage: string };
export type FontReport = { family: string; missing: readonly FontGlyph[] };

function tag(view: DataView, offset: number): string {
  return String.fromCharCode(
    view.getUint8(offset),
    view.getUint8(offset + 1),
    view.getUint8(offset + 2),
    view.getUint8(offset + 3),
  );
}

function tableOffsets(view: DataView): Map<string, number> {
  const tables = new Map<string, number>();
  const tableCount = view.getUint16(4);
  for (let index = 0; index < tableCount; index += 1) {
    const record = 12 + index * 16;
    tables.set(tag(view, record), view.getUint32(record + 8));
  }
  return tables;
}

function familyName(view: DataView, base: number | undefined): string {
  if (base === undefined) return "(unknown)";
  const count = view.getUint16(base + 2);
  const stringOffset = view.getUint16(base + 4);
  for (let index = 0; index < count; index += 1) {
    const record = base + 6 + index * 12;
    const platform = view.getUint16(record);
    const nameId = view.getUint16(record + 6);
    if (nameId !== 1 || (platform !== 3 && platform !== 0)) continue;
    const length = view.getUint16(record + 8);
    const offset = view.getUint16(record + 10);
    const start = base + stringOffset + offset;
    let value = "";
    for (let index2 = 0; index2 < length; index2 += 2) {
      value += String.fromCharCode(view.getUint16(start + index2));
    }
    return value;
  }
  return "(unknown)";
}

function codepoints(view: DataView, base: number | undefined): Set<number> {
  const points = new Set<number>();
  if (base === undefined) return points;

  const subtableCount = view.getUint16(base + 2);
  let chosen = -1;
  let best = 0;
  for (let index = 0; index < subtableCount; index += 1) {
    const record = base + 4 + index * 8;
    const platform = view.getUint16(record);
    const encoding = view.getUint16(record + 2);
    const offset = base + view.getUint32(record + 4);
    const format = view.getUint16(offset);
    const score =
      platform === 3 && encoding === 10 && format === 12
        ? 5
        : platform === 3 && encoding === 1
          ? 4
          : platform === 0
            ? 2
            : 0;
    if (score > best) {
      best = score;
      chosen = offset;
    }
  }
  if (chosen < 0) return points;

  if (view.getUint16(chosen) === 12) {
    const groups = view.getUint32(chosen + 12);
    for (let index = 0; index < groups; index += 1) {
      const group = chosen + 16 + index * 12;
      const start = view.getUint32(group);
      const end = view.getUint32(group + 4);
      for (let code = start; code <= end && code - start < 5000; code += 1) {
        points.add(code);
      }
    }
    return points;
  }

  const segCount = view.getUint16(chosen + 6) / 2;
  const endCodes = chosen + 14;
  const startCodes = endCodes + segCount * 2 + 2;
  for (let segment = 0; segment < segCount; segment += 1) {
    const end = view.getUint16(endCodes + segment * 2);
    const start = view.getUint16(startCodes + segment * 2);
    for (let code = start; code <= end && code !== 0xffff; code += 1) {
      points.add(code);
    }
  }
  return points;
}

/** The family of a font and the glyphs it is missing. */
export function readFont(bytes: ArrayBuffer): FontReport {
  const view = new DataView(bytes);
  const tables = tableOffsets(view);
  const family = familyName(view, tables.get("name"));
  const points = codepoints(view, tables.get("cmap"));
  const missing: FontGlyph[] = [];
  for (const { glyph, code, usage } of GLYPHS) {
    if (!points.has(code)) missing.push({ glyph, code, usage });
  }
  return { family, missing };
}
