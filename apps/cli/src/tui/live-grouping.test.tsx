import { describe, expect, test } from "bun:test";
import type { AgentEvent } from "@morse/core";
import { DARK, GLYPH, SPINNER_FRAMES } from "@morse/ui";
import { renderToString } from "ink";
import { ThemeProvider } from "./theme";
import { initialState, reduce, settleRun } from "./state";
import { ToolGroupView } from "./components/tool-group";
import { TranscriptItemView } from "./components/transcript";

function render(
  items: ReturnType<typeof initialState>["live"],
  showToolCalls = false,
): string {
  return renderToString(
    <ThemeProvider theme={DARK}>
      {items.map((item) => (
        <TranscriptItemView
          key={item.id}
          item={item}
          reasoning={false}
          showToolCalls={showToolCalls}
        />
      ))}
    </ThemeProvider>,
    { columns: 80 },
  ).replace(/\x1b\[[0-9;]*m/g, "");
}

const events: AgentEvent[] = [
  { type: "tool_call", call: { name: "read", args: { path: "a.ts" } } },
  {
    type: "tool_result",
    call: { name: "read", args: { path: "a.ts" } },
    result: { ok: true, output: "a" },
  },
  { type: "tool_call", call: { name: "read", args: { path: "b.ts" } } },
  {
    type: "tool_result",
    call: { name: "read", args: { path: "b.ts" } },
    result: { ok: true, output: "b" },
  },
  { type: "tool_call", call: { name: "list", args: { path: "src" } } },
];

describe("live tool grouping", () => {
  test("live calls of one intent share a header", () => {
    const state = events.reduce(reduce, initialState({ model: "luna" }));
    const out = render(state.live);
    expect(out).toContain("Read 2 files");
    expect(out).toContain("Listing 1 folder");
    expect(out).not.toContain("Reading 3 files");
  });

  test("the header hides its calls until they are toggled open", () => {
    const state = events.reduce(reduce, initialState({ model: "luna" }));
    const closed = render(state.live);
    const open = render(state.live, true);
    expect(closed).toContain("Read 2 files  ctrl+t show");
    expect(closed).toContain("ctrl+t show");
    expect(closed).not.toContain("a.ts");
    expect(closed).not.toContain("src");
    expect(open).toContain("a.ts");
    expect(open).toContain("src");
    expect(open).toContain("ctrl+t hide");
  });

  test("the detail drawer renders rows without a second header", () => {
    const state = events.reduce(reduce, initialState({ model: "luna" }));
    const calls = state.live.flatMap((item) =>
      item.kind === "tool_group" ? item.calls : [],
    );
    const out = renderToString(
      <ThemeProvider theme={DARK}>
        <ToolGroupView calls={calls} expanded header={false} />
      </ThemeProvider>,
      { columns: 80 },
    );
    expect(out).toContain("a.ts");
    expect(out).toContain("src");
    expect(out).not.toContain("Reading 3 files");
    expect(out).not.toContain("ctrl+t");
  });

  test("a change of intent starts a second live header", () => {
    const mixed: AgentEvent[] = [
      { type: "tool_call", call: { name: "read", args: { path: "a.ts" } } },
      { type: "tool_call", call: { name: "bash", args: { command: "ls" } } },
    ];
    const state = mixed.reduce(reduce, initialState({ model: "luna" }));
    const out = render(state.live);
    expect(out).toContain("Reading 1 file");
    expect(out).toContain("Running a command");
  });

  test("settling keeps the same headers", () => {
    const before = events.reduce(reduce, initialState({ model: "luna" }));
    const after = settleRun(before);
    const groups = after.settled.filter((item) => item.kind === "tool_group");
    expect(render(groups)).toBe(render(before.live));
  });

  test("a running call uses the animated spinner glyph", () => {
    const running: AgentEvent[] = [
      { type: "tool_call", call: { name: "read", args: { path: "a.ts" } } },
    ];
    const state = running.reduce(reduce, initialState({ model: "luna" }));
    const out = render(state.live, true);
    expect(SPINNER_FRAMES.some((frame) => out.includes(frame))).toBe(true);
    expect(out).not.toContain(GLYPH.active);
  });
});
