import { describe, expect, test } from "bun:test";
import type { AgentEvent } from "@morse/core";
import { DARK } from "@morse/ui/theme";
import { GLYPH, SPINNER_FRAMES } from "@morse/ui/glyphs";
import { renderToString } from "ink";
import { ThemeProvider } from "./theme";
import { initialState, reduce, settleRun } from "./state/state";
import { ToolGroupView } from "./components/tool-group";
import { TranscriptItemView } from "./components/transcript";

function render(items: ReturnType<typeof initialState>["live"]): string {
  return renderToString(
    <ThemeProvider theme={DARK}>
      {items.map((item) => (
        <TranscriptItemView key={item.id} item={item} reasoning={false} />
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
  test("quiet calls share one inline headline", () => {
    const state = events.reduce(reduce, initialState({ model: "luna" }));
    const out = render(state.live);
    expect(out).toContain("Reading 2 files, Listing 1 folder");
    expect(out).not.toContain("Reading 3 files");
  });

  test("the quiet headline has no expansion hint or call rows", () => {
    const state = events.reduce(reduce, initialState({ model: "luna" }));
    const out = render(state.live);
    expect(out).not.toContain("ctrl+t");
    expect(out).not.toContain("a.ts");
    expect(out).not.toContain("src");
  });

  test("detail calls render rows without a header", () => {
    const mixed: AgentEvent[] = [
      {
        type: "tool_call",
        call: { name: "bash", args: { command: "bun test" } },
      },
      {
        type: "tool_result",
        call: { name: "bash", args: { command: "bun test" } },
        result: { ok: true, output: "483 pass" },
      },
    ];
    const state = mixed.reduce(reduce, initialState({ model: "luna" }));
    const calls = state.live.flatMap((item) =>
      item.kind === "tool_group" ? item.calls : [],
    );
    const out = renderToString(
      <ThemeProvider theme={DARK}>
        <ToolGroupView calls={calls} header={false} />
      </ThemeProvider>,
      { columns: 80 },
    );
    expect(out).toContain("{ran bun test}");
    expect(out).not.toContain("ctrl+t");
  });

  test("a bash call shows the command and three result lines", () => {
    const events: AgentEvent[] = [
      {
        type: "tool_call",
        call: { name: "bash", args: { command: "bun test" } },
      },
      {
        type: "tool_result",
        call: { name: "bash", args: { command: "bun test" } },
        result: {
          ok: true,
          output: "one\ntwo\nthree\nfour\nfive",
        },
      },
    ];
    const state = events.reduce(reduce, initialState({ model: "luna" }));
    const calls = state.live.flatMap((item) =>
      item.kind === "tool_group" ? item.calls : [],
    );
    const out = renderToString(
      <ThemeProvider theme={DARK}>
        <ToolGroupView calls={calls} header={false} />
      </ThemeProvider>,
      { columns: 80 },
    ).replace(/\x1b\[[0-9;]*m/g, "");
    expect(out).toContain("{ran bun test}");
    expect(out).toContain("one");
    expect(out).toContain("three");
    expect(out).not.toContain("four");
  });

  test("a search call shows two result lines", () => {
    const events: AgentEvent[] = [
      {
        type: "tool_call",
        call: { name: "search", args: { pattern: "TODO" } },
      },
      {
        type: "tool_result",
        call: { name: "search", args: { pattern: "TODO" } },
        result: { ok: true, output: "a.ts:1\nb.ts:2\nc.ts:3" },
      },
    ];
    const state = events.reduce(reduce, initialState({ model: "luna" }));
    const calls = state.live.flatMap((item) =>
      item.kind === "tool_group" ? item.calls : [],
    );
    const out = renderToString(
      <ThemeProvider theme={DARK}>
        <ToolGroupView calls={calls} header={false} />
      </ThemeProvider>,
      { columns: 80 },
    ).replace(/\x1b\[[0-9;]*m/g, "");
    expect(out).toContain("a.ts:1");
    expect(out).toContain("b.ts:2");
    expect(out).not.toContain("c.ts:3");
  });

  test("a read call shows only the file name", () => {
    const events: AgentEvent[] = [
      { type: "tool_call", call: { name: "read", args: { path: "a.ts" } } },
      {
        type: "tool_result",
        call: { name: "read", args: { path: "a.ts" } },
        result: { ok: true, output: "line 1\nline 2" },
      },
    ];
    const state = events.reduce(reduce, initialState({ model: "luna" }));
    const calls = state.live.flatMap((item) =>
      item.kind === "tool_group" ? item.calls : [],
    );
    const out = renderToString(
      <ThemeProvider theme={DARK}>
        <ToolGroupView calls={calls} header={false} />
      </ThemeProvider>,
      { columns: 80 },
    ).replace(/\x1b\[[0-9;]*m/g, "");
    expect(out).toContain("{read a.ts}");
    expect(out).not.toContain("line 1");
  });

  test("a write call shows the path and five content lines", () => {
    const events: AgentEvent[] = [
      {
        type: "tool_call",
        call: {
          name: "write",
          args: {
            files: [
              { path: "docs.md", content: "one\ntwo\nthree\nfour\nfive\nsix" },
            ],
          },
        },
      },
      {
        type: "tool_result",
        call: {
          name: "write",
          args: {
            files: [
              { path: "docs.md", content: "one\ntwo\nthree\nfour\nfive\nsix" },
            ],
          },
        },
        result: { ok: true, output: "wrote 1 file: docs.md" },
      },
    ];
    const state = events.reduce(reduce, initialState({ model: "luna" }));
    const calls = state.live.flatMap((item) =>
      item.kind === "tool_group" ? item.calls : [],
    );
    const out = renderToString(
      <ThemeProvider theme={DARK}>
        <ToolGroupView calls={calls} header={false} />
      </ThemeProvider>,
      { columns: 80 },
    ).replace(/\x1b\[[0-9;]*m/g, "");
    expect(out).toContain("{write docs.md}");
    expect(out).toContain("five");
    expect(out).not.toContain("six");
  });

  test("an edit call shows the old and new lines in split columns", () => {
    const events: AgentEvent[] = [
      {
        type: "tool_call",
        call: {
          name: "edit",
          args: {
            path: "a.ts",
            edits: [{ oldString: "old line", newString: "new line" }],
          },
        },
      },
      {
        type: "tool_result",
        call: {
          name: "edit",
          args: {
            path: "a.ts",
            edits: [{ oldString: "old line", newString: "new line" }],
          },
        },
        result: { ok: true, output: "edited a.ts" },
      },
    ];
    const state = events.reduce(reduce, initialState({ model: "luna" }));
    const calls = state.live.flatMap((item) =>
      item.kind === "tool_group" ? item.calls : [],
    );
    const out = renderToString(
      <ThemeProvider theme={DARK}>
        <ToolGroupView calls={calls} header={false} />
      </ThemeProvider>,
      { columns: 80 },
    ).replace(/\x1b\[[0-9;]*m/g, "");
    expect(out).toContain("{edit a.ts}");
    expect(out).toContain("old line");
    expect(out).toContain("new line");
  });

  test("a change of intent starts a second live header", () => {
    const mixed: AgentEvent[] = [
      { type: "tool_call", call: { name: "read", args: { path: "a.ts" } } },
      { type: "tool_call", call: { name: "bash", args: { command: "ls" } } },
    ];
    const state = mixed.reduce(reduce, initialState({ model: "luna" }));
    const out = render(state.live);
    expect(out).toContain("{reading a.ts}");
    expect(out).toContain("{running ls}");
  });

  test("settling keeps the same headers", () => {
    const before = events.reduce(reduce, initialState({ model: "luna" }));
    const after = settleRun(before);
    const groups = after.settled.filter((item) => item.kind === "tool_group");
    expect(render(groups)).toBe(render(before.live));
  });

  test("a running tool call does not add a second animation", () => {
    const running: AgentEvent[] = [
      { type: "tool_call", call: { name: "read", args: { path: "a.ts" } } },
    ];
    const state = running.reduce(reduce, initialState({ model: "luna" }));
    const out = render(state.live);
    expect(out).toContain("{reading a.ts}");
    expect(SPINNER_FRAMES.some((frame) => out.includes(frame))).toBe(false);
    expect(out).not.toContain(GLYPH.active);
  });
});
