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
import { GLYPHS } from "@morse/ui";
import { readFont } from "../apps/cli/src/font";

const DEFAULT_CANDIDATES = [
  join(homedir(), "AppData/Microsoft/Windows/Fonts/GeistMono-Regular.ttf"),
  join(
    homedir(),
    "AppData/Local/Microsoft/Windows/Fonts/GeistMono-Regular.ttf",
  ),
  "/Library/Fonts/GeistMono-Regular.ttf",
  "/System/Library/Fonts/GeistMono-Regular.ttf",
];

const NOT_FOUND =
  "No font file given and Geist Mono was not found. Pass a font file path.";

type FontInspection = {
  readonly lines: readonly string[];
  readonly failures: readonly string[];
  readonly exitCode: 0 | 1 | 2;
};

async function inspectFont(requestedPath?: string): Promise<FontInspection> {
  const fontPath =
    requestedPath ?? DEFAULT_CANDIDATES.find((p) => existsSync(p));

  if (!fontPath || !existsSync(fontPath)) {
    return { lines: [], failures: [NOT_FOUND], exitCode: 2 };
  }

  const report = readFont(await Bun.file(fontPath).arrayBuffer());
  const lines = [`font: ${fontPath}`, `family: ${report.family}`];

  const missingCodes = new Set(report.missing.map((glyph) => glyph.code));
  for (const { glyph, code, usage } of GLYPHS) {
    const present = !missingCodes.has(code);
    lines.push(
      `${present ? "ok  " : "MISS"} ${glyph}  U+${code.toString(16).toUpperCase().padStart(4, "0")}  ${usage}`,
    );
  }

  if (report.missing.length > 0) {
    return {
      lines,
      failures: [
        `${report.missing.length} glyph(s) are missing. They will render as tofu boxes.`,
      ],
      exitCode: 1,
    };
  }
  return { lines, failures: [], exitCode: 0 };
}

export async function checkFont(fontPath?: string): Promise<string[]> {
  return [...(await inspectFont(fontPath)).failures];
}

if (import.meta.main) {
  const result = await inspectFont(process.argv[2]);
  for (const line of result.lines) console.log(line);
  if (result.exitCode === 2) {
    for (const failure of result.failures) console.error(failure);
    process.exit(2);
  }
  if (result.exitCode === 1) {
    for (const failure of result.failures) console.error(`\n${failure}`);
    process.exit(1);
  }
  console.log("\nEvery glyph the renderer draws is present.");
}
