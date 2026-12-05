import { describe, expect, test } from "bun:test";
import { DARK } from "@morse/ui/theme";
import { GLYPH, SPINNER_FRAMES } from "@morse/ui/glyphs";
import { renderToString } from "ink";
import type { ReactNode } from "react";
import { initialState } from "../state/state";
import { helpText } from "../command-help";
import { ThemeProvider } from "../theme";
import type { ApprovalState, ToolCallState } from "../types";
import { ApprovalView } from "./approval";
import { Rule, shortcutsBarText, StatusBar } from "./chrome";
import { Composer } from "./composer";
import { RunStatus } from "./phase";
import { Spinner } from "./spinner";
import { ToolGroupView } from "./tool-group";
import { RunSummaryLine, TranscriptItemView } from "./transcript";

function render(node: ReactNode): string {
  return renderToString(<ThemeProvider theme={DARK}>{node}</ThemeProvider>);
}

describe("tui glyphs", () => {
  test("the composer starts with the arrow prompt", () => {
    const out = render(
      <Composer state={initialState({ model: "m" }).composer} menu={null} />,
    );
    expect(out).toContain(GLYPH.prompt);
  });

  test("the composer has top and bottom rule lines and padded content", () => {
    const out = render(
      <Composer state={initialState({ model: "m" }).composer} menu={null} />,
    );
    const rows = out.split("\n");
    expect(rows[0]?.startsWith(GLYPH.rule)).toBe(true);
    expect(rows[0]?.endsWith(GLYPH.rule)).toBe(true);
    expect(rows[1]?.startsWith(GLYPH.prompt)).toBe(true);
    expect(rows.at(-1)?.startsWith(GLYPH.rule)).toBe(true);
    expect(out).not.toContain("│");
    for (const corner of ["╭", "╮", "╰", "╯"])
      expect(out).not.toContain(corner);
  });

  test("a multiline draft grows the composer and keeps continuation rows aligned", () => {
    const out = render(
      <Composer
        state={{
          ...initialState({ model: "m" }).composer,
          text: "one\ntwo",
          cursor: 7,
        }}
        menu={null}
      />,
    );
    const rows = out.split("\n");
    expect(rows).toHaveLength(4);
    expect(rows[1]).toContain(`${GLYPH.prompt} one`);
    expect(rows[2]).toContain("  two");
  });

  test("a locked composer keeps its prompt and text visible", () => {
    const initial = initialState({ model: "m" }).composer;
    const out = render(
      <Composer
        state={{ ...initial, text: "draft", cursor: 5, locked: true }}
        menu={null}
      />,
    );
    expect(out).toContain(GLYPH.prompt);
    expect(out).toContain("draft");
    expect(
      render(<Composer state={{ ...initial, locked: true }} menu={null} />),
    ).not.toContain("Type a message");
  });

  test("the morsing indicator stays out of the composer", () => {
    const composer = render(
      <Composer state={initialState({ model: "m" }).composer} menu={null} />,
    );
    expect(composer).not.toContain("morsing");

    const status = render(
      <RunStatus
        phase="thinking"
        startedAt={Date.now()}
        usage={{ inputTokens: 12, outputTokens: 3 }}
      />,
    );
    expect(status).toContain("morsing");
    expect(status).toContain("15");
  });

  test("the user bubble uses the composer arrow as its left gutter", () => {
    const out = render(
      <TranscriptItemView
        item={{ id: "u1", kind: "user", text: "hello", ts: 0 }}
        reasoning={false}
      />,
    );
    expect(out).toContain("hello");
    expect(out).toContain(GLYPH.prompt);
    expect(out).not.toContain(GLYPH.block);
  });

  test("the tool group header shows the headline without a success marker", () => {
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
    expect(out).not.toContain(GLYPH.done);
    expect(out).toContain("{read a.ts}");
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

  test("shortcuts read keys colon label joined by bars, stopping at overflow", () => {
    expect(shortcutsBarText("enter send · alt+enter newline · /help", 60)).toBe(
      "enter:send  │  alt+enter:newline  │  /help",
    );
    expect(shortcutsBarText("enter send · alt+enter newline · /help", 12)).toBe(
      "enter:send",
    );
    expect(shortcutsBarText("working · please wait", 40)).toBe(
      "working  │  please wait",
    );
    expect(shortcutsBarText("", 10)).toBe("");
  });

  test("the rule is the minus-like border glyph, repeated", () => {
    const out = render(<Rule />).trim();
    expect(out.length).toBeGreaterThan(0);
    expect([...out].every((ch) => ch === GLYPH.rule)).toBe(true);
  });

  test("the status bar shows path, model, tokens, and percent", () => {
    const out = render(
      <StatusBar
        cwd="C:/demo/project"
        model="GPT 6.1 luna"
        contextPercent={24}
        contextTokens={150000}
      />,
    );
    expect(out).not.toContain("ready");
    expect(out).not.toContain(GLYPH.idle);
    expect(out).toContain("C:/demo/project");
    expect(out).toContain("luna");
    expect(out).toContain("150.0k (24%)");
    expect(out).not.toContain(GLYPH.block);
    expect(out).not.toContain("enter send");
  });

  test("the status bar shows grok used-over-total when the window is known", () => {
    const out = render(
      <StatusBar
        cwd="C:/demo/project"
        model="GPT 6.1 luna"
        contextPercent={15}
        contextTokens={150000}
        contextTotal={1000000}
      />,
    );
    expect(out).toContain("150K / 1.0M");
    expect(out).not.toContain("(15%)");
  });

  test("the status bar leads with the branch when one is known", () => {
    const out = render(
      <StatusBar
        cwd="C:/demo/project"
        model="GPT 6.1 luna"
        branch="feat/login"
        contextPercent={0}
        contextTokens={0}
      />,
    );
    expect(out).toContain("feat/login │ C:/demo/project");
    const detached = render(
      <StatusBar
        cwd="C:/demo/project"
        model="GPT 6.1 luna"
        branch=""
        contextPercent={0}
        contextTokens={0}
      />,
    );
    expect(detached).toContain("detached │ C:/demo/project");
  });

  test("the status bar shows a dash when no tokens are counted", () => {
    const out = render(
      <StatusBar
        cwd="C:/demo/project"
        model="GPT 6.1 luna"
        contextPercent={0}
        contextTokens={0}
      />,
    );
    expect(out).toContain("- (0%)");
    expect(out).not.toContain(GLYPH.block);
  });

  test("a multi-line notice keeps every row in one gutter", () => {
    const out = render(
      <TranscriptItemView
        item={{
          id: "help",
          kind: "system",
          variant: "warn",
          text: helpText(),
          ts: 0,
        }}
        reasoning={false}
      />,
    );
    const rows = out.split("\n").filter((row) => row.trim().length > 0);
    expect(rows.length).toBeGreaterThan(1);
    expect(rows.every((row) => row.startsWith("/"))).toBe(true);
  });

  test("the run summary reports speed and duration", () => {
    const out = render(
      <RunSummaryLine
        item={{
          id: "r1",
          kind: "run_summary",
          stopReason: "end_turn",
          usage: { inputTokens: 10, outputTokens: 30 },
          durationMs: 1000,
          model: "luna",
          contextPercent: 4,
          turns: 2,
          ts: 0,
        }}
      />,
    );
    expect(out).toContain("30.0 tok/s");
    expect(out).toContain("1.0s");
    expect(out).not.toContain("luna");
    expect(out).not.toContain("ctx 4%");
    expect(out).not.toContain("2 turns");
    expect(out).not.toContain(GLYPH.done);
  });
});
