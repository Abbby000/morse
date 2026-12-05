import { describe, expect, test } from "bun:test";
import { GLYPH } from "@morse/ui/glyphs";
import type { AgentEvent } from "@morse/core";
import { SIDEBAR_GAP, sidebarWidth } from "./terminal/sidebar-width";
import { driveTui } from "./test-harness/verify-tui";

const MODELS = [
  {
    ref: "openai/gpt-5",
    providerId: "openai",
    displayName: "GPT-5",
    contextWindow: 272000,
    reasoningLevels: ["low", "medium", "high"],
    active: false,
  },
  {
    ref: "anthropic/claude",
    providerId: "anthropic",
    displayName: "Claude",
    contextWindow: 200000,
    reasoningLevels: [],
    active: false,
  },
] as const;

describe("driven TUI", () => {
  test("typing appears at the composer", async () => {
    const driver = await driveTui();
    try {
      await driver.send("hello");
      expect(driver.frame()).toContain(`${GLYPH.prompt} hello`);
    } finally {
      await driver.stop();
    }
  });

  test("idle status bar keeps the shortcut hints visible", async () => {
    const driver = await driveTui();
    try {
      expect(driver.frame()).toContain("enter:send");
      expect(driver.frame()).toContain("alt+enter:newline");
      expect(driver.frame()).toContain("/help");
    } finally {
      await driver.stop();
    }
  });

  test("the idle frame repeats no metadata or shortcut rows", async () => {
    const driver = await driveTui();
    try {
      const screen = driver.screen();
      expect(screen.split("C:/demo").length - 1).toBe(1);
      expect(screen.split("/help").length - 1).toBe(1);
      expect(screen).toContain("- (0%)");
    } finally {
      await driver.stop();
    }
  });

  test("the frame fills the viewport and insets the composer past the left stick", async () => {
    const driver = await driveTui({ columns: 40, rows: 10 });
    try {
      const firstFrame = driver.rawOutput().split("\u001b[?2026l")[0] ?? "";
      expect(firstFrame.split("\n")).toHaveLength(10);

      const screen = driver.screenModel();
      for (let row = 0; row < 10; row += 1) {
        expect(screen.cell(row, 39)).toBe(" ");
      }
      const composerRow = screen
        .lines()
        .findIndex((line) => line.includes(GLYPH.prompt));
      expect(composerRow).toBeGreaterThan(-1);
      const promptColumn =
        screen.lines()[composerRow]?.indexOf(GLYPH.prompt) ?? -1;
      expect(promptColumn).toBe(sidebarWidth(40) + SIDEBAR_GAP + 2);
      expect(screen.cell(composerRow - 1, promptColumn)).toBe(GLYPH.rule);
      expect(screen.cell(composerRow + 1, promptColumn)).toBe(GLYPH.rule);
      expect(screen.cell(composerRow, promptColumn)).toBe(GLYPH.prompt);
      expect(screen.lines()[composerRow]?.trim()).toBe(GLYPH.prompt);
      expect(screen.cell(composerRow, 37)).toBe(" ");
      expect(screen.cell(composerRow, 38)).toBe(" ");
      expect(screen.cell(composerRow, 39)).toBe(" ");
    } finally {
      await driver.stop();
    }
  });

  test("the left stick reserves two ninths of the width on every row", async () => {
    const columns = 45;
    const rows = 12;
    const driver = await driveTui({ columns, rows });
    try {
      const stick = sidebarWidth(columns);
      expect(stick).toBe(10);
      const screen = driver.screenModel();
      for (let row = 0; row < rows; row += 1) {
        for (let column = 0; column < stick; column += 1) {
          expect(screen.cell(row, column)).toBe(" ");
        }
      }
      const lines = screen.lines();
      const composerRow = lines.findIndex((line) =>
        line.includes(GLYPH.prompt),
      );
      expect(lines[composerRow]?.indexOf(GLYPH.prompt)).toBe(
        stick + SIDEBAR_GAP + 2,
      );
    } finally {
      await driver.stop();
    }
  });

  test("every rendered row paints the theme background", () => {
    const result = Bun.spawnSync({
      cmd: [
        process.execPath,
        "apps/cli/src/tui/test-harness/verify-render-layer.ts",
      ],
      cwd: process.cwd(),
      env: { ...process.env, FORCE_COLOR: "3" },
      stdout: "pipe",
      stderr: "pipe",
    });
    expect(result.exitCode).toBe(0);
    expect(result.stdout.toString()).toContain(
      "render layer ok: 24 background rows",
    );
  });

  test("explicit and runtime light themes paint real light frames", () => {
    const result = Bun.spawnSync({
      cmd: [process.execPath, "apps/cli/src/tui/test-harness/verify-theme.ts"],
      cwd: process.cwd(),
      env: { ...process.env, FORCE_COLOR: "3" },
      stdout: "pipe",
      stderr: "pipe",
    });
    expect(result.exitCode).toBe(0);
    expect(result.stdout.toString()).toContain(
      "theme frames ok: explicit light and runtime light",
    );
  });

  test("a running turn shows its phase and elapsed time above the composer", async () => {
    const driver = await driveTui(
      {},
      {
        gate: true,
        onRun: () => [{ type: "run_start" }],
      },
    );
    try {
      await driver.send("go");
      await driver.send("\r");
      await driver.waitForFrame("morsing");
      const screen = driver.screen();
      const rows = screen.split("\n");
      const phaseRow = rows.findIndex((row) => row.includes("morsing"));
      const composerRow = rows.findLastIndex((row) =>
        row.includes(GLYPH.prompt),
      );
      expect(phaseRow).toBeGreaterThan(-1);
      expect(composerRow).toBeGreaterThan(phaseRow);
      expect(screen).toMatch(/morsing.*\d+\.\d+s/);
    } finally {
      await driver.stop();
    }
  });

  test("quiet tool groups show counted list headlines", async () => {
    const driver = await driveTui(
      {},
      {
        onRun: () => [
          { type: "run_start" },
          {
            type: "tool_call",
            call: { name: "list", args: { path: "src" } },
          },
          {
            type: "tool_result",
            call: { name: "list", args: { path: "src" } },
            result: { ok: true, output: "src\n" },
          },
          {
            type: "tool_call",
            call: { name: "list", args: { path: "docs" } },
          },
          {
            type: "tool_result",
            call: { name: "list", args: { path: "docs" } },
            result: { ok: true, output: "docs\n" },
          },
          {
            type: "tool_call",
            call: { name: "search", args: { pattern: "TODO" } },
          },
          {
            type: "tool_result",
            call: { name: "search", args: { pattern: "TODO" } },
            result: { ok: true, output: "src/a.ts:1: TODO\n" },
          },
          {
            type: "tool_call",
            call: { name: "grep", args: { pattern: "FIXME" } },
          },
          {
            type: "tool_result",
            call: { name: "grep", args: { pattern: "FIXME" } },
            result: { ok: true, output: "src/b.ts:2: FIXME\n" },
          },
        ],
      },
    );
    try {
      await driver.send("go");
      await driver.send("\r");
      await driver.waitForFrame("Listed 2 folders");
      const screen = driver.screen();
      expect(screen).toContain("Listed 2 folders");
      expect(screen).toContain("{search TODO}");
      expect(screen).toContain("{search FIXME}");
      expect(screen).toContain("TODO");
      expect(screen).toContain("FIXME");
    } finally {
      await driver.stop();
    }
  });

  test("a completed run reports model, speed, and elapsed time", async () => {
    const driver = await driveTui(
      {},
      {
        onRun: () => [
          { type: "run_start" },
          { type: "usage", usage: { inputTokens: 1200, outputTokens: 340 } },
          {
            type: "run_complete",
            stopReason: "end_turn",
            usage: { inputTokens: 1200, outputTokens: 340 },
            durationMs: 2000,
            model: "luna",
            contextPercent: 12,
          },
        ],
      },
    );
    try {
      await driver.send("go");
      await driver.send("\r");
      const screen = driver.screen();
      expect(screen).toContain("luna");
      expect(screen).toContain("170.0 tok/s");
      expect(screen).toContain("2.0s");
      expect(screen).toContain("morsed for 2.0s");
      expect(screen).not.toContain("1 turn");
      expect(screen).not.toContain("1.2k in / 340 out");
      expect(screen).not.toContain("ctx 12%");
      expect(screen).not.toContain(GLYPH.done);
    } finally {
      await driver.stop();
    }
  });

  test("a long answer stays visible after the run summary arrives", async () => {
    const answer = Array.from(
      { length: 15 },
      (_, index) => `Answer line ${index + 1}`,
    ).join("\n");
    const driver = await driveTui(
      {},
      {
        onRun: () => [
          { type: "run_start" },
          { type: "assistant_text_delta", text: answer },
          {
            type: "run_complete",
            stopReason: "end_turn",
            usage: { inputTokens: 123, outputTokens: 45 },
            durationMs: 1500,
            model: "luna",
            contextPercent: 7,
          },
        ],
      },
    );
    try {
      await driver.send("go");
      await driver.send("\r");
      await driver.waitForFrame("Answer line 15");
      const screen = driver.screen();
      expect(screen.match(/Answer line \d+/g)?.length ?? 0).toBeGreaterThan(5);
      expect(screen).toContain("Answer line 15");
      expect(screen).toContain("30.0 tok/s");
    } finally {
      await driver.stop();
    }
  });

  test("assistant text across a tool call renders once", async () => {
    const events: AgentEvent[] = [
      { type: "run_start" },
      { type: "assistant_text_delta", text: "Before **tool**.\n" },
      {
        type: "tool_call",
        call: { name: "read", args: { path: "a.ts" } },
      },
      {
        type: "tool_result",
        call: { name: "read", args: { path: "a.ts" } },
        result: { ok: true, output: "a" },
      },
      { type: "assistant_text_delta", text: "After *tool*.\n" },
      {
        type: "run_complete",
        stopReason: "end_turn",
        usage: { inputTokens: 1, outputTokens: 1 },
        durationMs: 1,
        model: "luna",
        contextPercent: 1,
      },
    ];
    const driver = await driveTui(
      { columns: 80, rows: 32 },
      { onRun: () => events },
    );
    try {
      await driver.send("go");
      await driver.send("\r");
      await driver.waitForFrame("After");
      const screen = driver.screen();
      expect(screen.split("Before").length - 1).toBe(1);
      expect(screen.split("After").length - 1).toBe(1);
    } finally {
      await driver.stop();
    }
  });

  test("editing shortcuts work in the real renderer", async () => {
    const driver = await driveTui();
    try {
      await driver.send("hello world");
      await driver.send("\u001b[H");
      await driver.send("!");
      expect(driver.frame()).toContain(`${GLYPH.prompt} !hello world`);
      await driver.send("\u0001");
      await driver.send("A");
      expect(driver.frame()).toContain(`${GLYPH.prompt} A!hello world`);
      await driver.send("\u000b");
      expect(driver.frame()).toContain(`${GLYPH.prompt} A`);
    } finally {
      await driver.stop();
    }
  });

  test("long drafts keep the insertion point visible", async () => {
    const driver = await driveTui();
    try {
      await driver.send("x".repeat(120));
      await driver.send("\u001b[H");
      await driver.send("!");
      const line =
        driver
          .frame()
          .split("\n")
          .find((value) => value.includes(GLYPH.prompt)) ?? "";
      const draft = line.split(GLYPH.prompt)[1]?.trimStart() ?? "";
      expect(draft.startsWith("!")).toBe(true);
      expect(draft.slice(0, 5)).toContain("!");
      expect(draft.length).toBeLessThan(120);
      expect(draft).not.toContain("x".repeat(100));
    } finally {
      await driver.stop();
    }
  });

  test("paste inserts the whole block", async () => {
    const driver = await driveTui();
    try {
      await driver.send("\u001b[200~one\r\ntwo\u001b[201~");
      expect(driver.frame()).toContain("one");
      expect(driver.output()).toContain("two");
    } finally {
      await driver.stop();
    }
  });

  test("enter sends the prompt and keeps it in the transcript", async () => {
    const driver = await driveTui({
      reasoning: false,
    });
    try {
      await driver.send("fix the test");
      await driver.send("\r");
      expect(driver.runs()).toEqual(["fix the test"]);
      const screen = driver.screen();
      expect(screen).toContain("fix the test");
      const rows = screen.split("\n");
      const bubbleRow = rows.find((row) => row.includes("fix the test"));
      const composerRow = rows.findLast((row) => row.includes(GLYPH.prompt));
      expect(bubbleRow).toBeDefined();
      expect(bubbleRow).toContain(GLYPH.prompt);
      expect(composerRow).toBeDefined();
      expect(bubbleRow?.indexOf(GLYPH.prompt)).toBe(
        composerRow?.indexOf(GLYPH.prompt),
      );
    } finally {
      await driver.stop();
    }
  });

  test("alt+enter inserts a newline instead of sending", async () => {
    const driver = await driveTui();
    try {
      await driver.send("first");
      await driver.send("\u001b\r");
      await driver.send("second");
      expect(driver.runs()).toEqual([]);
      expect(driver.frame()).toContain("first");
      expect(driver.frame()).toContain("second");
    } finally {
      await driver.stop();
    }
  });

  test("history is available even with a draft in the composer", async () => {
    const driver = await driveTui();
    try {
      await driver.send("first\r");
      await driver.send("draft");
      await driver.send("\u001b[A");
      expect(driver.frame()).toContain(`${GLYPH.prompt} first`);
    } finally {
      await driver.stop();
    }
  });

  test("ctrl+r reveals reasoning in the renderer", async () => {
    const driver = await driveTui(
      {},
      { onRun: () => [{ type: "reasoning_delta", text: "checking imports" }] },
    );
    try {
      await driver.send("look");
      await driver.send("\r");
      expect(driver.frame()).not.toContain("checking imports");
      await driver.send("\u0012");
      expect(driver.frame()).toContain("checking imports");
    } finally {
      await driver.stop();
    }
  });

  test("tool call headlines have no expansion hint", async () => {
    const driver = await driveTui(
      {},
      {
        onRun: () => [
          { type: "tool_call", call: { name: "read", args: { path: "a.ts" } } },
        ],
      },
    );
    try {
      await driver.send("look");
      await driver.send("\r");
      await driver.waitForFrame("{reading a.ts}");
      expect(driver.frame()).not.toContain("ctrl+t");
      expect(driver.frame()).toContain("{reading a.ts}");
      await driver.send("\u0014");
      expect(driver.frame()).toContain("{reading a.ts}");
    } finally {
      await driver.stop();
    }
  });

  test("escape clears the draft", async () => {
    const driver = await driveTui();
    try {
      await driver.send("draft");
      await driver.send("\u001b");
      expect(driver.frame()).not.toContain(`${GLYPH.prompt} draft`);
    } finally {
      await driver.stop();
    }
  });

  test("the first interrupt explains how to quit", async () => {
    const driver = await driveTui();
    try {
      await driver.send("\u0003");
      expect(driver.frame()).toContain("interrupted");
      expect(driver.frame()).toContain("again to quit");
    } finally {
      await driver.stop();
    }
  });

  test("an approval request shows the command and consequences", async () => {
    const driver = await driveTui();
    try {
      const pending = driver.requestApproval({
        command: "bun test",
        cwd: "/repo",
      });
      await driver.waitForFrame([
        "permission required",
        "bun test",
        "remember this command",
        "stop this tool call",
        "1-3 pick",
      ]);
      expect(driver.frame()).toContain("permission required");
      expect(driver.frame()).toContain("bun test");
      expect(driver.frame()).toContain("remember this command");
      expect(driver.frame()).toContain("stop this tool call");
      expect(driver.frame()).toContain("1-3 pick");
      await driver.send("1");
      expect(await pending).toBe(true);
    } finally {
      await driver.stop();
    }
  });

  test("allow for session covers later variants of the same command", async () => {
    const driver = await driveTui();
    try {
      const first = driver.requestApproval({
        command: "bun test src",
        cwd: "/repo",
      });
      await driver.waitForFrame("permission required");
      await driver.send("a");
      expect(await first).toBe(true);

      const second = driver.requestApproval({
        command: "bun test src/other",
        cwd: "/repo",
      });
      const answered = await Promise.race([
        second.then(() => true),
        new Promise<boolean>((resolve) =>
          setTimeout(() => resolve(false), 250),
        ),
      ]);
      expect(answered).toBe(true);
    } finally {
      await driver.stop();
    }
  });

  test("tab completes a typed slash command", async () => {
    const driver = await driveTui();
    try {
      await driver.send("/he");
      await driver.send("\t");
      expect(driver.frame()).toMatch(/\/help\s+show these commands/);
    } finally {
      await driver.stop();
    }
  });

  test("a slash opens a command menu that arrow keys can choose from", async () => {
    const driver = await driveTui();
    try {
      await driver.send("/");
      expect(driver.frame()).toContain(`${GLYPH.prompt} /reset`);
      expect(driver.frame()).toContain("clear the conversation");
      expect(driver.frame()).toContain("/reset");
      await driver.send("\u001b[B");
      expect(driver.frame()).toContain("/help");
      await driver.send("\r");
      await driver.waitForOutput("clear the conversation");
      expect(driver.output()).toContain("clear the conversation");
    } finally {
      await driver.stop();
    }
  });

  test("theme and status show submenus before running", async () => {
    const driver = await driveTui();
    try {
      await driver.send("/theme");
      expect(driver.frame()).not.toContain("[dark|light|auto]");
      expect(driver.frame()).toContain("terminal background");
      await driver.send("\u001b[B");
      expect(driver.frame()).toContain("light");
      await driver.send("\r");
      expect(driver.output()).not.toContain("theme set to light");

      await driver.send("/status");
      expect(driver.frame()).toContain("input and output tokens");
      await driver.send("\u001b[B");
      await driver.send("\u001b[B");
      expect(driver.frame()).toContain("usage");
      await driver.send("\r");
      await driver.waitForOutput("in /");
      expect(driver.output()).toContain("in /");
    } finally {
      await driver.stop();
    }
  });

  test("model and variant menus select model and thinking without a comment", async () => {
    let reloads = 0;
    const driver = await driveTui({
      cwd: process.cwd(),
      models: MODELS,
      onConnectChange: () => {
        reloads += 1;
      },
    });
    try {
      await driver.send("/models");
      expect(driver.frame()).toContain("GPT-5");
      await driver.send("\r");
      await driver.waitForConnectCall("use:openai/gpt-5");
      await driver.waitForSession((session) => session.model === "GPT-5");
      expect(driver.connectCalls()).toContain("use:openai/gpt-5");
      expect(
        driver.connectCalls().some((call) => call.startsWith("effort:")),
      ).toBe(false);
      expect(driver.connectSelection().modelRef).toBe("openai/gpt-5");
      expect(driver.connectSelection().effort).toBeNull();
      expect(driver.frame()).toMatch(/GPT-5\s+0 \/\s*272K/);
      expect(reloads).toBe(1);
      expect(driver.output()).not.toContain("using openai/gpt-5");

      await driver.send("/variants");
      expect(driver.frame()).toContain("GPT-5");
      await driver.send("\r");
      expect(driver.frame()).toContain("medium");
      await driver.send("\u001b[B");
      await driver.send("\r");
      await driver.waitForConnectCall("effort:medium");
      await driver.waitForSession((session) => session.effort === "medium");
      expect(driver.connectCalls()).toContain("use:openai/gpt-5");
      expect(driver.connectCalls()).toContain("effort:medium");
      expect(driver.connectSelection().modelRef).toBe("openai/gpt-5");
      expect(driver.connectSelection().effort).toBe("medium");
      expect(driver.frame()).toMatch(/GPT-5\s+"medium"/);
      expect(reloads).toBe(2);
      expect(driver.output()).not.toContain("effort medium");
    } finally {
      await driver.stop();
    }
  });

  test("slash commands give feedback and reach the host", async () => {
    const driver = await driveTui();
    try {
      await driver.send("/help");
      await driver.send("\r");
      await driver.waitForOutput("clear the conversation");
      expect(driver.output()).toContain("clear the conversation");
      await driver.send("/connect status");
      await driver.send("\r");
      await driver.waitForConnectCall("view");
      expect(driver.connectCalls()).toContain("view");
    } finally {
      await driver.stop();
    }
  });

  test("--no-alt-screen leaves the frame in scrollback", async () => {
    const driver = await driveTui({ alternateScreen: false });
    try {
      await driver.send("hello");
      const raw = driver.rawOutput();
      expect(raw).not.toContain("\u001b[?1049h");
      expect(raw).not.toContain("\u001b[?1049l");
      expect(driver.frame()).toContain(`${GLYPH.prompt} hello`);
    } finally {
      await driver.stop();
    }
  });

  test("the transcript keeps older items in the continuous session", async () => {
    const driver = await driveTui(
      { columns: 40, rows: 12 },
      {
        onRun: () =>
          Array.from({ length: 8 }, (_, index) => ({
            type: "compaction",
            removed: index + 1,
          })),
      },
    );
    try {
      await driver.send("go");
      await driver.send("\r");
      await driver.waitForFrame("Compacted 8 older");
      expect(driver.frame()).toContain("items.");
      expect(driver.frame()).not.toContain("pgup/pgdn");
      expect(driver.frame()).not.toContain("older ·");
    } finally {
      await driver.stop();
    }
  });

  test("a second turn keeps the first question and answer visible", async () => {
    let run = 0;
    const driver = await driveTui(
      { columns: 80, rows: 32 },
      {
        onRun: () => {
          run += 1;
          return [
            { type: "assistant_text_delta", text: `answer ${run}` },
            {
              type: "run_complete",
              stopReason: "end_turn",
              usage: { inputTokens: 10, outputTokens: 10 },
              durationMs: 100,
              model: "luna",
              contextPercent: 1,
            },
          ];
        },
      },
    );
    try {
      await driver.send("question one");
      await driver.send("\r");
      await driver.waitForFrame("answer 1");
      await driver.send("question two");
      await driver.send("\r");
      await driver.waitForFrame("answer 2");
      const screen = driver.screen();
      expect(screen).toContain("question one");
      expect(screen).toContain("answer 1");
      expect(screen).toContain("question two");
      expect(screen).toContain("answer 2");
    } finally {
      await driver.stop();
    }
  });
});
