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
import { readFont } from "../packages/cli/src/font";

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

const report = readFont(await Bun.file(fontPath).arrayBuffer());
console.log(`font: ${fontPath}`);
console.log(`family: ${report.family}`);

const missingCodes = new Set(report.missing.map((glyph) => glyph.code));
for (const { glyph, code, usage } of GLYPHS) {
  const present = !missingCodes.has(code);
  console.log(
    `${present ? "ok  " : "MISS"} ${glyph}  U+${code.toString(16).toUpperCase().padStart(4, "0")}  ${usage}`,
  );
}

if (report.missing.length > 0) {
  console.error(
    `\n${report.missing.length} glyph(s) are missing. They will render as tofu boxes.`,
  );
  process.exit(1);
}
console.log("\nEvery glyph the renderer draws is present.");
