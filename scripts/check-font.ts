/**
 * Checks that a font contains every glyph the morse renderer draws.
 *
 * A missing glyph renders as a tofu box, which silently ruins the layout, so
 * the font is verified rather than assumed.
 *
 *   bun scripts/check-font.ts [font-file]
 */
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

const GLYPHS: Array<[string, number, string]> = [
  ["●", 0x25cf, "event marker"],
  ["└", 0x2514, "result branch"],
  ["─", 0x2500, "branch and rules"],
  ["│", 0x2502, "frame bar"],
  ["╭", 0x256d, "frame corner"],
  ["╰", 0x2570, "frame corner"],
  ["›", 0x203a, "prompt marker"],
  ["·", 0x00b7, "separator"],
  ["…", 0x2026, "truncation"],
];

const DEFAULT_CANDIDATES = [
  join(homedir(), "AppData/Microsoft/Windows/Fonts/GeistMono-Regular.ttf"),
  join(
    homedir(),
    "AppData/Local/Microsoft/Windows/Fonts/GeistMono-Regular.ttf",
  ),
  "/Library/Fonts/GeistMono-Regular.ttf",
  "/System/Library/Fonts/GeistMono-Regular.ttf",
];

const fontPath =
  process.argv[2] ?? DEFAULT_CANDIDATES.find((p) => existsSync(p));

if (!fontPath || !existsSync(fontPath)) {
  console.error(
    "No font file given and Geist Mono was not found. Pass a font file path.",
  );
  process.exit(2);
}

const bytes = await Bun.file(fontPath).arrayBuffer();
const view = new DataView(bytes);
const tag = (offset: number): string =>
  String.fromCharCode(
    view.getUint8(offset),
    view.getUint8(offset + 1),
    view.getUint8(offset + 2),
    view.getUint8(offset + 3),
  );

const tables = new Map<string, { offset: number }>();
const tableCount = view.getUint16(4);
for (let index = 0; index < tableCount; index += 1) {
  const record = 12 + index * 16;
  tables.set(tag(record), { offset: view.getUint32(record + 8) });
}

function familyName(): string {
  const table = tables.get("name");
  if (!table) return "(unknown)";
  const base = table.offset;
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
    for (let i = 0; i < length; i += 2) {
      value += String.fromCharCode(view.getUint16(start + i));
    }
    return value;
  }
  return "(unknown)";
}

function codepoints(): Set<number> {
  const points = new Set<number>();
  const table = tables.get("cmap");
  if (!table) return points;
  const base = table.offset;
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

const points = codepoints();
console.log(`font: ${fontPath}`);
console.log(`family: ${familyName()}`);

let missing = 0;
for (const [glyph, code, usage] of GLYPHS) {
  const present = points.has(code);
  if (!present) missing += 1;
  console.log(
    `${present ? "ok  " : "MISS"} ${glyph}  U+${code.toString(16).toUpperCase().padStart(4, "0")}  ${usage}`,
  );
}

if (missing > 0) {
  console.error(
    `\n${missing} glyph(s) are missing. They will render as tofu boxes.`,
  );
  process.exit(1);
}
console.log("\nEvery glyph the renderer draws is present.");
