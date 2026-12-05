export {};

process.env["FORCE_COLOR"] = "3";

const { driveTui } = await import("./verify-tui");
const { LIGHT } = await import("@morse/ui");

const columns = 80;
const rows = 24;
const hex = LIGHT.color.background.hex;
const light = `\u001b[48;2;${Number.parseInt(hex.slice(1, 3), 16)};${Number.parseInt(hex.slice(3, 5), 16)};${Number.parseInt(hex.slice(5, 7), 16)}m`;
const dark = "\u001b[48;2;10;10;10m";

function firstFrame(raw: string): string {
  return raw.split("\u001b[?2026l")[0] ?? "";
}

function lastFrame(raw: string): string {
  const parts = raw.split("\u001b[?2026l");
  return parts.at(-2) ?? parts.at(-1) ?? "";
}

function assertBackground(frame: string, background: string, label: string) {
  const lines = frame.split("\n");
  if (lines.length !== rows) {
    throw new Error(`${label}: expected ${rows} rows, got ${lines.length}`);
  }
  for (const [index, line] of lines.entries()) {
    if (!line.includes(background)) {
      throw new Error(`${label}: row ${index} misses the theme background`);
    }
  }
}

async function waitForBackground(driver: Awaited<ReturnType<typeof driveTui>>) {
  const deadline = Date.now() + 2000;
  while (Date.now() < deadline) {
    if (lastFrame(driver.rawOutput()).includes(light)) return;
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
  throw new Error("runtime light background never appeared");
}

const explicit = await driveTui({ columns, rows, theme: "light" });
try {
  assertBackground(firstFrame(explicit.rawOutput()), light, "explicit light");
} finally {
  await explicit.stop();
}

const runtime = await driveTui({ columns, rows, theme: "dark" });
try {
  assertBackground(firstFrame(runtime.rawOutput()), dark, "initial dark");
  await runtime.send("/theme light");
  await runtime.send("\r");
  await waitForBackground(runtime);
  assertBackground(lastFrame(runtime.rawOutput()), light, "runtime light");
} finally {
  await runtime.stop();
}

process.stdout.write("theme frames ok: explicit light and runtime light\n");
