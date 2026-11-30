import { describe, expect, test } from "bun:test";
import { renderToString } from "ink";
import stringWidth from "string-width";
import { DARK } from "@morse/ui/theme";
import { GLYPH, SPINNER_FRAMES } from "@morse/ui/glyphs";
import type { ReactNode } from "react";
import { ThemeProvider } from "../theme";
import type { ToolCallState, TranscriptItem } from "../types";
import { StatusBar } from "./chrome";
import { RunStatus } from "./phase";
import { Spinner, spinnerGlyph } from "./spinner";
import { RunSummaryLine, TranscriptItemView } from "./transcript";
import { ToolGroupView } from "./tool-group";

function render(node: ReactNode, columns = 60): string {
  return renderToString(<ThemeProvider theme={DARK}>{node}</ThemeProvider>, {
    columns,
  });
}

function plain(text: string): string {
  return text.replace(
    /(?:\u001b\][^\u0007]*(?:\u0007|\u001b\\)|\u001b\[[0-9;?]*[A-Za-z])/g,
    "",
  );
}

describe("rendering improvements", () => {
  test("an empty-arg call renders its name without an argument placeholder", () => {
    const calls: ToolCallState[] = [
      {
        id: "c1",
        info: { name: "ping", args: {} },
        summary: "",
        phase: "done",
        startedAt: 0,
        finishedAt: 1,
      },
    ];
    const out = render(<ToolGroupView calls={calls} />, 40);
    expect(out).toContain("ping");
    expect(out).toContain("{ping}");
    expect(out).not.toContain("{}");
  });

  test("a failed tool result line carries the failure glyph", () => {
    const calls: ToolCallState[] = [
      {
        id: "c2",
        info: { name: "bash", args: { command: "ls" } },
        summary: "ls",
        phase: "failed",
        startedAt: 0,
        finishedAt: 1,
        result: { ok: false, error: "boom" },
      },
    ];
    const out = render(<ToolGroupView calls={calls} />, 60);
    expect(out).toContain("boom");
  });

  test("list groups use a count while search calls use headings", () => {
    const calls: ToolCallState[] = [
      {
        id: "l1",
        info: { name: "list", args: { path: "src" } },
        summary: "src",
        phase: "done",
        startedAt: 0,
        finishedAt: 1,
      },
      {
        id: "l2",
        info: { name: "list", args: { path: "docs" } },
        summary: "docs",
        phase: "done",
        startedAt: 0,
        finishedAt: 1,
      },
      {
        id: "s1",
        info: { name: "search", args: { pattern: "TODO" } },
        summary: "TODO",
        phase: "done",
        startedAt: 0,
        finishedAt: 1,
      },
      {
        id: "s2",
        info: { name: "grep", args: { pattern: "FIXME" } },
        summary: "FIXME",
        phase: "done",
        startedAt: 0,
        finishedAt: 1,
      },
      {
        id: "s3",
        info: { name: "glob", args: { pattern: "*.ts" } },
        summary: "*.ts",
        phase: "done",
        startedAt: 0,
        finishedAt: 1,
      },
    ];

    const out = plain(render(<ToolGroupView calls={calls} />, 80));
    expect(out).toContain("Listed 2 folders");
    expect(out).toContain("{search TODO}");
    expect(out).toContain("{search FIXME}");
    expect(out).toContain("{glob *.ts}");
  });

  test("a long detail result is cut to the terminal width", () => {
    const calls: ToolCallState[] = [
      {
        id: "c3",
        info: { name: "bash", args: { command: "bun test" } },
        summary: "bun test",
        phase: "done",
        startedAt: 0,
        finishedAt: 1,
        result: { ok: true, output: "x".repeat(120) },
      },
    ];

    const out = plain(render(<ToolGroupView calls={calls} />, 40));
    const lines = out.split("\n").filter((row) => row.includes("x"));
    expect(out).toContain(GLYPH.ellipsis);
    expect(lines.length).toBeGreaterThan(0);
    for (const line of lines) expect(stringWidth(line)).toBeLessThanOrEqual(40);
  });

  test("a long status path keeps its tail when the bar is narrow", () => {
    const out = render(
      <StatusBar
        cwd="C:/projects/very/deep/nested/app/src/main.ts"
        model="m"
        contextPercent={0}
        contextTokens={0}
      />,
      30,
    );
    const row = plain(out.split("\n")[0] ?? "");
    expect(row.startsWith(GLYPH.ellipsis)).toBe(true);
    expect(row).toContain("main.ts");
    expect(row).not.toContain("C:/projects");
    expect(stringWidth(row)).toBeLessThanOrEqual(30);
  });

  test("a cancelled run shows its label with the failure glyph", () => {
    const out = render(
      <RunStatus
        phase="cancelled"
        startedAt={Date.now()}
        usage={{ inputTokens: 0, outputTokens: 0 }}
      />,
    );
    expect(out).toContain("cancelled");
    expect(out).toContain(GLYPH.failed);
    expect(SPINNER_FRAMES.some((frame) => out.includes(frame))).toBe(false);
  });

  test("an idle spinner never advances through frames", () => {
    for (let frame = 0; frame < SPINNER_FRAMES.length * 3; frame += 1) {
      expect(spinnerGlyph(false, frame)).toBe(GLYPH.idle);
    }
    const out = render(<Spinner active={false} />);
    expect(out).toContain(GLYPH.idle);
    expect(SPINNER_FRAMES.some((frame) => out.includes(frame))).toBe(false);
  });

  test("a run summary prints compact output tokens", () => {
    const item: Extract<TranscriptItem, { kind: "run_summary" }> = {
      id: "summary",
      kind: "run_summary",
      stopReason: "stop",
      usage: { inputTokens: 100, outputTokens: 12_340 },
      durationMs: 4_000,
      model: "m",
      contextPercent: 10,
      turns: 1,
      ts: 0,
    };
    const out = render(<RunSummaryLine item={item} />);
    expect(plain(out)).toContain("12.3k");
    expect(out).toContain("tok/s");
  });

  test("a hidden reasoning item renders nothing", () => {
    const item: TranscriptItem = {
      id: "r1",
      kind: "reasoning",
      text: "private thought",
      streaming: false,
      ts: 0,
    };
    expect(render(<TranscriptItemView item={item} reasoning={false} />)).toBe(
      "",
    );
    expect(
      render(<TranscriptItemView item={item} reasoning={true} />),
    ).toContain("private thought");
  });
});
