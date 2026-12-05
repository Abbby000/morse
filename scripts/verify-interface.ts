/**
 * Interface audit for the interactive TUI.
 *
 * Renders the real component into a fake TTY and replays Ink's output onto an
 * 80x24 grid, then checks what a person would actually see. Run it with:
 *   bun scripts/verify-interface.ts
 */
import type { AgentEvent } from "@morse/core";
import { GLYPH, SPINNER_FRAMES } from "@morse/ui/glyphs";
import { driveTui } from "../apps/cli/src/tui/test-harness/verify-tui";

const CWD = process.cwd();

type Screens = {
  idle: string;
  typed: string;
  running: string;
  completed: string;
  approval: string;
  error: string;
  help: string;
  narrow: string;
};

const PROMPT = "add a --json flag to the doctor command";

function runEvents(): AgentEvent[] {
  return [
    { type: "run_start" },
    { type: "user_message", text: PROMPT },
    {
      type: "reasoning_delta",
      text: "I need to read the argument parser first.",
    },
    {
      type: "assistant_text_delta",
      text: "I'll read the argument parser, then wire the flag through.\n",
    },
    {
      type: "tool_call",
      call: { name: "read", args: { path: "apps/cli/src/args.ts" } },
    },
    {
      type: "tool_result",
      call: { name: "read", args: { path: "apps/cli/src/args.ts" } },
      result: { ok: true, output: "line 1\nline 2" },
    },
  ];
}

function completeEvents(): AgentEvent[] {
  return [
    ...runEvents(),
    {
      type: "assistant_text_delta",
      text: "Done. The flag is wired through and the parser test passes.\n",
    },
    { type: "usage", usage: { inputTokens: 1200, outputTokens: 340 } },
    {
      type: "run_complete",
      stopReason: "end_turn",
      usage: { inputTokens: 1200, outputTokens: 340 },
      durationMs: 4200,
      model: "luna",
      contextPercent: 12,
    },
  ];
}

async function capture(): Promise<Screens> {
  const idleDriver = await driveTui({ cwd: CWD });
  const idle = idleDriver.screen();
  await idleDriver.send("hello there");
  const typed = idleDriver.screen();
  await idleDriver.stop();

  const runningDriver = await driveTui(
    { cwd: CWD },
    { gate: true, onRun: () => runEvents() },
  );
  await runningDriver.send(PROMPT);
  await runningDriver.send("\r");
  const running = runningDriver.screen();
  await runningDriver.stop();

  const completeDriver = await driveTui(
    { cwd: CWD },
    { onRun: () => completeEvents() },
  );
  await completeDriver.send(PROMPT);
  await completeDriver.send("\r");
  await completeDriver.send("");
  const completed = completeDriver.screen();
  await completeDriver.stop();

  const approvalDriver = await driveTui({ cwd: CWD });
  const pending = approvalDriver.requestApproval({
    command: "rm -rf dist",
    cwd: CWD,
  });
  await approvalDriver.send("");
  const approval = approvalDriver.screen();
  await approvalDriver.send("3");
  await pending;
  await approvalDriver.stop();

  const errorDriver = await driveTui(
    { cwd: CWD },
    { fail: new Error("connection refused") },
  );
  await errorDriver.send("are you there");
  await errorDriver.send("\r");
  await errorDriver.send("");
  const error = errorDriver.screen();
  await errorDriver.stop();

  const helpDriver = await driveTui({ cwd: CWD });
  await helpDriver.send("/help");
  await helpDriver.send("\r");
  await helpDriver.send("");
  const help = helpDriver.screen();
  await helpDriver.stop();

  const narrowDriver = await driveTui({ cwd: CWD, columns: 60, rows: 20 });
  const narrow = narrowDriver.screen();
  await narrowDriver.stop();

  return { idle, typed, running, completed, approval, error, help, narrow };
}

type Check = {
  readonly name: string;
  readonly pass: boolean;
  readonly detail: string;
};

function lines(screen: string): string[] {
  return screen.split("\n");
}

function indexOf(screen: string, needle: string): number {
  return lines(screen).findIndex((line) => line.includes(needle));
}

function hasBlankRun(screen: string): boolean {
  const rows = screen.split("\n");
  const composerAt = rows.findIndex((row) => row.includes("────"));
  const transcript = (
    composerAt >= 0 ? rows.slice(0, composerAt) : rows
  ).filter((row) => !row.includes("────"));
  while (transcript.at(-1)?.trim() === "") transcript.pop();
  return transcript.join("\n").includes("\n\n\n");
}

function checks(screens: Screens): Check[] {
  const completed = lines(screens.completed);
  const idle = lines(screens.idle);
  const running = screens.running;
  const narrow = lines(screens.narrow);
  const help = lines(screens.help);
  const approval = screens.approval;

  const promptAt = indexOf(screens.completed, PROMPT);
  const composerAt = indexOf(screens.completed, "────");
  const transcriptFirst =
    promptAt >= 0 &&
    composerAt > promptAt &&
    indexOf(screens.completed, "────") > promptAt;

  const metadataRows = idle.filter((line) =>
    line.includes("morse_code"),
  ).length;
  const metadataOnce = metadataRows === 1;

  const hintRows = idle.filter(
    (line) => line.includes("/help") || line.includes("alt+enter"),
  ).length;

  const liveProgress =
    /morsing/.test(running) &&
    new RegExp(`[${SPINNER_FRAMES.join("")}${GLYPH.active}]`).test(running) &&
    /\(\d+(?:\.\d+)?[kM]? · \d+(\.\d+)?s\)/.test(running);

  const summary =
    completed.some((line) => /\d+\.\d+ tok\/s/.test(line)) &&
    completed.some((line) => /\d+(\.\d+)?s/.test(line)) &&
    completed.some((line) => /[\d.]+[kM]? \(\d+%\)/.test(line));

  const assistantLine = completed.find((line) =>
    line.includes("I'll read the argument parser"),
  );
  const toolLine = completed.find((line) =>
    line.includes("{read apps/cli/src/args.ts}"),
  );
  const structure =
    assistantLine !== undefined &&
    assistantLine.startsWith("  ") &&
    toolLine !== undefined &&
    toolLine.startsWith("  ") &&
    !hasBlankRun(screens.completed);

  const composer = (screen: string[]): boolean =>
    screen.some((line) => line.includes(GLYPH.prompt));
  const narrowFits =
    narrow.every((line) => line.length <= 60) &&
    composer(narrow) &&
    screens.narrow.includes("morse_code");

  const approvalCard =
    approval.includes("rm -rf dist") &&
    approval.includes("allow once") &&
    approval.includes("allow for session") &&
    approval.includes("deny") &&
    approval.includes("1-3 pick");

  const errorLine =
    screens.error.includes("! connection refused") &&
    composer(lines(screens.error));

  const commandLines = help.filter((line) => line.includes("/reset"));
  const commandColumns = new Set(
    help.filter((line) => /^\s+\//.test(line)).map((line) => line.indexOf("/")),
  );
  const helpAligned =
    commandLines.length === 1 &&
    commandColumns.size === 1 &&
    help.every((line) => line.length <= 80);

  return [
    {
      name: "the transcript owns the top and the composer follows it",
      pass: transcriptFirst,
      detail: `prompt line ${promptAt + 1}, composer line ${composerAt + 1}`,
    },
    {
      name: "session metadata appears once",
      pass: metadataOnce,
      detail: `${metadataRows} idle rows name the folder`,
    },
    {
      name: "idle has one shortcut row",
      pass: hintRows <= 1,
      detail: `${hintRows} rows carry shortcuts`,
    },
    {
      name: "running shows phase, spinner, and elapsed time",
      pass: liveProgress,
      detail: liveProgress
        ? "phase, spinner, timer present"
        : "missing live progress",
    },
    {
      name: "completed run closes with a full summary",
      pass: summary,
      detail: summary
        ? "throughput, tokens, time, context present"
        : "summary is incomplete",
    },
    {
      name: "transcript blocks are indented and separated",
      pass: structure,
      detail: structure
        ? "gutter and spacing hold"
        : "flat text or doubled blanks",
    },
    {
      name: "narrow terminal fits and keeps the folder name",
      pass: narrowFits,
      detail: narrowFits ? "fits 60 columns" : "overflow or mangled path",
    },
    {
      name: "approval shows the command and numbered choices",
      pass: approvalCard,
      detail: approvalCard
        ? "command and choices present"
        : "approval card incomplete",
    },
    {
      name: "an error is explicit and leaves the prompt usable",
      pass: errorLine,
      detail: errorLine
        ? "error line and composer present"
        : "error state unclear",
    },
    {
      name: "help lists commands on aligned rows",
      pass: helpAligned,
      detail: helpAligned
        ? "aligned command rows"
        : "help rows misaligned or missing",
    },
  ];
}

const screens = await capture();
const results = checks(screens);
const passed = results.filter((result) => result.pass).length;
const score = passed;

for (const result of results) {
  console.log(
    `${result.pass ? "PASS" : "FAIL"}  ${result.name}  (${result.detail})`,
  );
}
console.log(`\ninterface score: ${score}/10`);

if (process.argv.includes("--screens")) {
  for (const [name, screen] of Object.entries(screens)) {
    console.log(`\n===== ${name} =====`);
    console.log(
      screen
        .split("\n")
        .map((line) => `|${line}`)
        .join("\n"),
    );
  }
}

process.exitCode = score === 10 ? 0 : 1;
