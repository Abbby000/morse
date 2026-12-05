export {};

process.env["FORCE_COLOR"] = "3";

const { driveTui } = await import("./verify-tui");
const { SIDEBAR_GAP, sidebarWidth } = await import("../terminal/sidebar-width");
const { GLYPH } = await import("@morse/ui/glyphs");

const columns = 80;
const rows = 24;
const background = "\u001b[48;2;10;10;10m";
const stick = "\u001b[48;2;18;18;18m";
const stickWidth = sidebarWidth(columns);
const driver = await driveTui({ columns, rows });

try {
  const firstFrame = driver.rawOutput().split("\u001b[?2026l")[0] ?? "";
  const lines = firstFrame.split("\n");
  if (lines.length !== rows) {
    throw new Error(`expected ${rows} rows, got ${lines.length}`);
  }
  for (const [index, line] of lines.entries()) {
    if (!line.includes(background) || !line.includes(stick)) {
      throw new Error(`row ${index} misses the background or the left stick`);
    }
  }
  const composer = lines.find((line) => line.includes(GLYPH.prompt));
  const inset = `${stick}${" ".repeat(stickWidth)}${background}${" ".repeat(SIDEBAR_GAP + 2)}`;
  if (composer === undefined || !composer.includes(inset)) {
    throw new Error("composer is not inset past the left stick");
  }
  process.stdout.write(`render layer ok: ${rows} background rows\n`);
} finally {
  await driver.stop();
}

const raw = driver.rawOutput();
if (!raw.includes("\u001b[?1049h") || !raw.includes("\u001b[?1049l")) {
  throw new Error("alternate screen was not entered and restored");
}
process.stdout.write("alternate screen ok\n");
