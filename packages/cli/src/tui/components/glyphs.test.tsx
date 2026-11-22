import { describe, expect, test } from "bun:test";
import { DARK, GLYPH, SPINNER_FRAMES } from "@morse/ui";
import { renderToString } from "ink";
import type { ReactNode } from "react";
import { initialState } from "../state";
import { ThemeProvider } from "../theme";
import type { ApprovalState, ToolCallState } from "../types";
import { ApprovalView } from "./approval";
import { Rule } from "./chrome";
import { Composer } from "./composer";
import { Spinner } from "./spinner";
import { ToolGroupView } from "./tool-group";
import { TranscriptItemView } from "./transcript";

/** Renders through the real dark theme, the way the shell paints it. */
function render(node: ReactNode): string {
  return renderToString(<ThemeProvider theme={DARK}>{node}</ThemeProvider>);
}

describe("tui glyphs", () => {
  test("the composer starts with the arrow prompt", () => {
    const out = render(
      <Composer state={initialState({ model: "m" }).composer} />,
    );
    expect(out).toContain(GLYPH.prompt);
  });

  test("the user bubble is a full-width box without the left block glyph", () => {
    const out = render(
      <TranscriptItemView
        item={{ id: "u1", kind: "user", text: "hello", ts: 0 }}
        reasoning={false}
      />,
    );
    expect(out).toContain("hello");
    expect(out).not.toContain(GLYPH.block);
  });

  test("the tool group header carries the tool marker", () => {
    const calls: ToolCallState[] = [
      {
        id: "c1",
        info: { name: "read", args: { path: "a.ts" } },
        summary: "a.ts",
        phase: "done",
        startedAt: 0,
        finishedAt: 5,
      },
    ];
    const out = render(<ToolGroupView calls={calls} />);
    expect(out).toContain(GLYPH.tool);
    expect(out).toContain("Explored 1 file");
  });

  test("the approval marks the selected choice with the active glyph", () => {
    const approval: ApprovalState = {
      id: "a1",
      request: { command: "rm -rf build", cwd: "/repo" },
      selected: 0,
      choices: ["allow_once", "allow_session", "deny"],
    };
    const out = render(<ApprovalView approval={approval} />);
    expect(out).toContain(GLYPH.active);
    expect(out).toContain(GLYPH.idle);
    expect(out).toContain("allow once");
  });

  test("the spinner shows a spinner frame while active, the idle glyph otherwise", () => {
    const activeOut = render(<Spinner active={true} />);
    expect(SPINNER_FRAMES.some((frame) => activeOut.includes(frame))).toBe(
      true,
    );
    const idleOut = render(<Spinner active={false} />);
    expect(idleOut).toContain(GLYPH.idle);
  });

  test("the rule is the minus-like border glyph, repeated", () => {
    const out = render(<Rule />).trim();
    expect(out.length).toBeGreaterThan(0);
    expect([...out].every((ch) => ch === GLYPH.rule)).toBe(true);
  });

  test("the run summary reports the cost of the run", () => {
    const out = render(
      <TranscriptItemView
        item={{
          id: "r1",
          kind: "run_summary",
          stopReason: "end_turn",
          usage: { inputTokens: 10, outputTokens: 2 },
          durationMs: 900,
          model: "luna",
          contextPercent: 4,
          turns: 2,
          ts: 0,
        }}
        reasoning={false}
      />,
    );
    expect(out).toContain("2 turns");
    expect(out).toContain("ctx 4%");
    expect(out).toContain("0.9s");
  });
});
