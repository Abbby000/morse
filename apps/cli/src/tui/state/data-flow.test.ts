import { expect, test } from "bun:test";
import {
  closeConnect,
  groupSettledToolCalls,
  initialState,
  notice,
  openConnect,
  reduce,
  setConnectMessage,
  settleRun,
  statusLine,
  type TuiConfig,
} from "./state";
import type { ToolCallState } from "../types";

const config: TuiConfig = { model: "luna", cwd: "/demo" };

const providers = [
  {
    id: "openai",
    label: "OpenAI",
    keyOptional: false,
    models: [],
    keyHelpUrl: "",
  },
] as const;

function approval() {
  return {
    id: "a1",
    request: { command: "bun test", cwd: "/demo" },
    selected: 0,
    choices: ["allow_once", "allow_session", "deny"] as const,
  };
}

function withApproval() {
  return { ...initialState(config), approval: approval() };
}

function modelStep() {
  return openConnect(
    initialState(config),
    {
      kind: "model",
      providerId: "openai",
      models: [
        {
          ref: "openai/gpt",
          providerId: "openai",
          displayName: "GPT",
          contextWindow: 8192,
          reasoningLevels: [],
          active: false,
        },
      ],
      selected: 2,
    },
    providers,
  );
}

function toolCall(id: string, phase: ToolCallState["phase"]): ToolCallState {
  return {
    id,
    info: { name: "read", args: { path: `${id}.ts` } },
    summary: `${id}.ts`,
    phase,
    startedAt: 0,
    finishedAt: phase === "running" ? undefined : 1,
  };
}

test("a new tool call clears a stale approval banner", () => {
  const next = reduce(withApproval(), {
    type: "tool_call",
    call: { name: "read", args: { path: "a.ts" } },
  });
  expect(next.approval).toBeNull();
  expect(next.run.phase).toBe("tool_running");
  expect(next.live.map((item) => item.kind)).toEqual(["tool_group"]);
});

test("compaction keeps the reader's scroll position", () => {
  const scrolled = { ...initialState(config), viewport: { offset: 5 } };
  const next = reduce(scrolled, { type: "compaction", removed: 2 });
  expect(next.viewport.offset).toBe(5);
  expect(next.settled.at(-1)).toMatchObject({
    kind: "system",
    variant: "compaction",
  });
});

test("a notice settles streaming text before it appends the warning", () => {
  const streaming = reduce(initialState(config), {
    type: "assistant_text_delta",
    text: "partial",
  });
  const next = notice(streaming, "network lost", "warn");
  expect(next.live).toHaveLength(0);
  expect(next.settled.map((item) => item.kind)).toEqual([
    "assistant",
    "system",
  ]);
  expect(next.settled[0]).toMatchObject({ text: "partial", streaming: false });
  expect(next.settled.at(-1)).toMatchObject({
    kind: "system",
    text: "network lost",
  });
});

test("a status line leaves the chosen theme untouched", () => {
  const base = initialState(config);
  const themed = { ...base, ui: { ...base.ui, theme: "light" as const } };
  expect(statusLine(themed, "saved").ui.theme).toBe("light");
});

test("a run summary reports the tokens seen in usage events", () => {
  let state = reduce(initialState(config), {
    type: "usage",
    usage: { inputTokens: 10, outputTokens: 2 },
  });
  state = reduce(state, {
    type: "usage",
    usage: { inputTokens: 5, outputTokens: 1 },
  });
  state = reduce(state, {
    type: "run_complete",
    stopReason: "end_turn",
    usage: { inputTokens: 0, outputTokens: 0 },
    durationMs: 20,
    model: "luna",
    contextPercent: 3,
  });
  const summary = state.settled.find((item) => item.kind === "run_summary");
  expect(summary).toMatchObject({
    kind: "run_summary",
    usage: { inputTokens: 15, outputTokens: 3 },
  });
});

test("failed calls are grouped apart from successful calls", () => {
  const settled = groupSettledToolCalls(
    [],
    [
      {
        id: "g1",
        kind: "tool_group",
        calls: [toolCall("f", "failed"), toolCall("d", "done")],
        ts: 0,
      },
    ],
  );
  const groups = settled.filter((item) => item.kind === "tool_group");
  expect(groups).toHaveLength(2);
  expect(
    groups.map((group) => group.kind === "tool_group" && group.calls[0]?.phase),
  ).toEqual(["failed", "done"]);
});

test("a connect message keeps the selected step", () => {
  const state = modelStep();
  const next = setConnectMessage(state, "retry");
  expect(next.connect?.step).toEqual(state.connect?.step);
  expect(next.connect?.message).toBe("retry");
  expect(next.connect?.busy).toBe(false);
});

test("closing connect drops connect work still queued as effects", () => {
  const base = modelStep();
  const state = {
    ...base,
    effects: [
      { kind: "connectCommand" as const, text: "/connect use openai/gpt" },
      { kind: "setTheme" as const, theme: "dark" as const },
      { kind: "connectUseModel" as const, ref: "openai/gpt" },
      { kind: "submit" as const, prompt: "hello" },
    ],
  };
  const next = closeConnect(state);
  expect(next.connect).toBeNull();
  expect(next.effects).toEqual([
    { kind: "setTheme", theme: "dark" },
    { kind: "submit", prompt: "hello" },
  ]);
});

test("a denial result marks its call denied instead of failed", () => {
  const call = { name: "bash", args: { command: "rm -rf /" } };
  let state = reduce(initialState(config), { type: "tool_call", call });
  state = reduce(state, {
    type: "tool_result",
    call,
    result: {
      ok: false,
      error: "the user denied permission to run this command. Do not retry it.",
    },
  });
  state = settleRun(state);
  const group = state.settled.find((item) => item.kind === "tool_group");
  expect(group).toMatchObject({
    kind: "tool_group",
    calls: [{ phase: "denied" }],
  });
});

test("usage outside an active run adds tokens but no turn", () => {
  const base = initialState(config);
  const completed = {
    ...base,
    run: { ...base.run, phase: "completed" as const },
  };
  const next = reduce(completed, {
    type: "usage",
    usage: { inputTokens: 7, outputTokens: 3 },
  });
  expect(next.run.turns).toBe(0);
  expect(next.run.usage).toEqual({ inputTokens: 7, outputTokens: 3 });
});

test("usage during an active run still counts a turn", () => {
  const base = initialState(config);
  const thinking = {
    ...base,
    run: { ...base.run, phase: "thinking" as const },
  };
  expect(
    reduce(thinking, {
      type: "usage",
      usage: { inputTokens: 4, outputTokens: 2 },
    }).run.turns,
  ).toBe(1);
});

test("a continuation start keeps the tokens already accumulated", () => {
  const base = initialState(config);
  const continued = {
    ...base,
    run: {
      ...base.run,
      phase: "completed" as const,
      usage: { inputTokens: 42, outputTokens: 9 },
      turns: 3,
    },
  };
  const next = reduce(continued, { type: "run_start" });
  expect(next.run.usage).toEqual({ inputTokens: 42, outputTokens: 9 });
  expect(next.run.phase).toBe("thinking");
});
