import { expect, test } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { checkFont } from "./check-font";

function fontBytes(ranges: readonly (readonly [number, number])[]): Uint8Array {
  const family = "Fixture Mono";
  const segments: readonly (readonly [number, number])[] = [
    ...ranges,
    [0xffff, 0xffff],
  ];
  const nameOffset = 12 + 2 * 16;
  const nameSize = 6 + 12 + family.length * 2;
  const cmapOffset = nameOffset + nameSize;
  const subtableOffset = 12;
  const format4Size = 16 + segments.length * 8;
  const cmapSize = subtableOffset + format4Size;
  const bytes = new Uint8Array(cmapOffset + cmapSize);
  const view = new DataView(bytes.buffer);
  const encoder = new TextEncoder();

  view.setUint32(0, 0x00010000);
  view.setUint16(4, 2);

  bytes.set(encoder.encode("name"), 12);
  view.setUint32(12 + 8, nameOffset);
  view.setUint32(12 + 12, nameSize);
  bytes.set(encoder.encode("cmap"), 28);
  view.setUint32(28 + 8, cmapOffset);
  view.setUint32(28 + 12, cmapSize);

  view.setUint16(nameOffset + 2, 1);
  view.setUint16(nameOffset + 4, 18);
  const nameRecord = nameOffset + 6;
  view.setUint16(nameRecord, 3);
  view.setUint16(nameRecord + 2, 1);
  view.setUint16(nameRecord + 6, 1);
  view.setUint16(nameRecord + 8, family.length * 2);
  for (let index = 0; index < family.length; index += 1) {
    view.setUint16(nameOffset + 18 + index * 2, family.charCodeAt(index));
  }

  view.setUint16(cmapOffset + 2, 1);
  const encodingRecord = cmapOffset + 4;
  view.setUint16(encodingRecord, 3);
  view.setUint16(encodingRecord + 2, 1);
  view.setUint32(encodingRecord + 4, subtableOffset);

  const subtable = cmapOffset + subtableOffset;
  view.setUint16(subtable, 4);
  view.setUint16(subtable + 2, format4Size);
  view.setUint16(subtable + 6, segments.length * 2);
  const endCodes = subtable + 14;
  const startCodes = endCodes + segments.length * 2 + 2;
  segments.forEach(([start, end], index) => {
    view.setUint16(endCodes + index * 2, end);
    view.setUint16(startCodes + index * 2, start);
  });

  return bytes;
}

function fixture(ranges: readonly (readonly [number, number])[]): {
  fontPath: string;
  cleanup(): void;
} {
  const root = mkdtempSync(join(tmpdir(), "morse-font-"));
  const fontPath = join(root, "fixture.ttf");
  writeFileSync(fontPath, fontBytes(ranges));
  return {
    fontPath,
    cleanup: () => rmSync(root, { recursive: true, force: true }),
  };
}

test("a font with every glyph passes", async () => {
  const { fontPath, cleanup } = fixture([[0x0000, 0xfffe]]);
  try {
    expect(await checkFont(fontPath)).toEqual([]);
  } finally {
    cleanup();
  }
});

test("a missing font file fails", async () => {
  const root = mkdtempSync(join(tmpdir(), "morse-font-"));
  try {
    expect(await checkFont(join(root, "missing.ttf"))).toEqual([
      "No font file given and Geist Mono was not found. Pass a font file path.",
    ]);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("a font missing one drawn glyph fails", async () => {
  const { fontPath, cleanup } = fixture([
    [0x0000, 0x2039],
    [0x203b, 0xfffe],
  ]);
  try {
    expect(await checkFont(fontPath)).toEqual([
      "1 glyph(s) are missing. They will render as tofu boxes.",
    ]);
  } finally {
    cleanup();
  }
});
