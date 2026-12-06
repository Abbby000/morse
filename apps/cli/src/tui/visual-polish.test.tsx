import { describe, expect, test } from "bun:test";
import type { AgentEvent } from "@morse/core";
import { GLYPH } from "@morse/ui/glyphs";
import { DARK } from "@morse/ui/theme";
import { renderToString } from "ink";
import type { ReactNode } from "react";
import { LOGO } from "./logo";
import { initialState } from "./state/state";
import { ThemeProvider } from "./theme";
import type { ToolCallState } from "./types";
import { Composer, cursorVisible } from "./components/composer";
import { shimmerOffset } from "./components/phase";
import { railShadeIndex, ToolCallView } from "./components/tool-call-view";

process.env["FORCE_COLOR"] = "3";
const { driveTui } = await import("./test-harness/verify-tui");

function render(node: ReactNode): string {
  return renderToString(<ThemeProvider theme={DARK}>{node}</ThemeProvider>);
}

describe("visual polish", () => {
  test("the empty composer has no placeholder text", () => {
    const out = render(
      <Composer state={initialState({ model: "m" }).composer} menu={null} />,
    );
    expect(out).not.toContain("Type a message");
    expect(out).toContain(GLYPH.prompt);
  });

  test("the morsing shimmer advances one shade per frame", () => {
    expect(shimmerOffset(0, 7)).toBe(0);
    expect(shimmerOffset(1, 7)).toBe(1);
    expect(shimmerOffset(6, 7)).toBe(6);
    expect(shimmerOffset(7, 7)).toBe(0);
    expect(shimmerOffset(-1, 7)).toBe(6);
    expect(shimmerOffset(3, 0)).toBe(0);
  });

  test("the running rail wave advances one shade per frame and row", () => {
    expect(railShadeIndex(0, 0, 6)).toBe(0);
    expect(railShadeIndex(1, 0, 6)).toBe(1);
    expect(railShadeIndex(0, 2, 6)).toBe(2);
    expect(railShadeIndex(7, 0, 6)).toBe(1);
    expect(railShadeIndex(-1, 0, 6)).toBe(5);
    expect(railShadeIndex(3, 0, 0)).toBe(0);
  });

  test("the cursor alternates on even frames and hides when locked", () => {
    expect(cursorVisible(0, false)).toBe(true);
    expect(cursorVisible(1, false)).toBe(false);
    expect(cursorVisible(2, false)).toBe(true);
    expect(cursorVisible(0, true)).toBe(false);
  });

  test("the morsed status is separated from the response", async () => {
    const events: AgentEvent[] = [
      { type: "run_start" },
      { type: "assistant_text_delta", text: "The answer is ready." },
      { type: "usage", usage: { inputTokens: 10, outputTokens: 20 } },
      {
        type: "run_complete",
        stopReason: "end_turn",
        usage: { inputTokens: 10, outputTokens: 20 },
        durationMs: 2000,
        model: "luna",
        contextPercent: 1,
      },
    ];
    const driver = await driveTui(
      { columns: 80, rows: 24 },
      { onRun: () => events },
    );
    try {
      await driver.send("go");
      await driver.send("\r");
      const lines = driver.screenModel().lines();
      const answer = lines.findIndex((line) =>
        line.includes("The answer is ready."),
      );
      const status = lines.findIndex((line) => line.includes("morsed for"));
      expect(answer).toBeGreaterThan(-1);
      // STATUS_GAP is one blank row: answer, blank, then the morsed status.
      expect(status - answer).toBe(2);
    } finally {
      await driver.stop();
    }
  });

  test("the header scrolls away once the transcript fills the pane", async () => {
    const answer = Array.from(
      { length: 20 },
      (_, index) => `Answer line ${index + 1}`,
    ).join("\n");
    const events: AgentEvent[] = [
      { type: "run_start" },
      { type: "assistant_text_delta", text: answer },
      {
        type: "run_complete",
        stopReason: "end_turn",
        usage: { inputTokens: 1, outputTokens: 1 },
        durationMs: 100,
        model: "luna",
        contextPercent: 1,
      },
    ];
    const driver = await driveTui(
      { columns: 80, rows: 24 },
      { onRun: () => events },
    );
    try {
      await driver.send("go");
      await driver.send("\r");
      const lines = driver.screenModel().lines();
      expect(lines.some((line) => line.includes(LOGO[0] ?? "@@"))).toBe(false);
    } finally {
      await driver.stop();
    }
  });

  test("truncated tool output reports the hidden line count", () => {
    const call: ToolCallState = {
      id: "b1",
      info: { name: "bash", args: { command: "bun test" } },
      summary: "bun test",
      phase: "done",
      startedAt: 0,
      finishedAt: 5,
      result: { ok: true, output: "one\ntwo\nthree\nfour" },
    };
    const out = render(<ToolCallView call={call} />);
    expect(out).toContain(`${GLYPH.ellipsis} 1 more line`);
    expect(out).toContain(GLYPH.toolDot);
  });

  test("the slash selection arrow lines up with the composer prompt", async () => {
    const driver = await driveTui({ columns: 80, rows: 24 });
    try {
      const composerColumn = driver
        .screenModel()
        .lines()
        .find((line) => line.includes(GLYPH.prompt))
        ?.indexOf(GLYPH.prompt);
      await driver.send("/");
      const selected = driver
        .screenModel()
        .lines()
        .find((line) => line.includes("/reset"));
      expect(composerColumn).toBeGreaterThan(0);
      expect(selected?.indexOf(GLYPH.prompt)).toBe(composerColumn);
      expect(driver.frame()).toContain(`${GLYPH.prompt} /reset`);
    } finally {
      await driver.stop();
    }
  });
});
