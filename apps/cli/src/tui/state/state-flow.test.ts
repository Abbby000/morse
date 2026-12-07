import { expect, test } from "bun:test";
import {
  initialState,
  notice,
  openConnect,
  reduce,
  setConnectBusy,
  setConnectMessage,
  MAX_SETTLED_ITEMS,
  statusLine,
  settleRun,
} from "./state";
import { finishRun } from "../input";

const providers = [
  {
    id: "openai",
    label: "OpenAI",
    keyOptional: false,
    models: [],
    keyHelpUrl: "",
  },
] as const;

function connectState() {
  return openConnect(
    initialState({ model: "m", cwd: "/demo" }),
    { kind: "provider", selected: 0 },
    providers,
  );
}

test("a new busy phase clears the previous connect message", () => {
  const informed = setConnectMessage(connectState(), "old error");
  const busy = setConnectBusy(informed, true);
  expect(busy.connect?.busy).toBe(true);
  expect(busy.connect?.message).toBeNull();
});

test("leaving busy keeps an existing message visible", () => {
  const informed = setConnectMessage(connectState(), "check the key");
  const idle = setConnectBusy(informed, false);
  expect(idle.connect?.message).toBe("check the key");
});

test("finishing a run drops the stale slash menu", () => {
  const state = {
    ...initialState({ model: "m", cwd: "/demo" }),
    slash: { kind: "commands", selected: 0 } as const,
    composer: {
      text: "draft",
      cursor: 5,
      locked: true,
      queued: [],
    },
  };
  const finished = finishRun(state);
  expect(finished.slash).toBeNull();
  expect(finished.composer.locked).toBe(false);
});

test("settled transcript is bounded in a long session", () => {
  let state = initialState({ model: "m", cwd: "/demo" });
  for (let i = 0; i < MAX_SETTLED_ITEMS + 25; i += 1) {
    state = statusLine(state, `step ${i}`);
  }
  expect(state.settled).toHaveLength(MAX_SETTLED_ITEMS);
  expect(state.settled.at(-1)).toMatchObject({
    text: `step ${MAX_SETTLED_ITEMS + 24}`,
  });
});

test("run_complete clears stale slash and approval state", () => {
  const state = {
    ...initialState({ model: "m", cwd: "/demo" }),
    slash: { kind: "commands", selected: 0 } as const,
    approval: {
      id: "a1",
      request: { command: "bun test", cwd: "/demo" },
      selected: 0,
      choices: ["allow_once", "allow_session", "deny"] as const,
    },
  } as ReturnType<typeof initialState>;
  const done = reduce(state, {
    type: "run_complete",
    stopReason: "end_turn",
    usage: { inputTokens: 0, outputTokens: 0 },
    durationMs: 0,
    model: "m",
    contextPercent: 0,
  });
  expect(done.slash).toBeNull();
  expect(done.approval).toBeNull();
});

test("settleRun clears the active tool id", () => {
  const state = {
    ...initialState({ model: "m", cwd: "/demo" }),
    live: [
      {
        id: "l1",
        kind: "assistant" as const,
        text: "answer",
        streaming: true,
        ts: 0,
      },
    ],
    run: {
      ...initialState({ model: "m", cwd: "/demo" }).run,
      activeToolId: "t1",
    },
  };
  expect(settleRun(state).run.activeToolId).toBeUndefined();
});

test("usage deltas never make token totals negative", () => {
  const state = initialState({ model: "m", cwd: "/demo" });
  const updated = reduce(state, {
    type: "usage",
    usage: { inputTokens: -10, outputTokens: -5 },
  });
  expect(updated.run.usage).toEqual({ inputTokens: 0, outputTokens: 0 });
});

test("run summaries respect the settled transcript cap", () => {
  let state = initialState({ model: "m", cwd: "/demo" });
  for (let i = 0; i < MAX_SETTLED_ITEMS + 5; i += 1) {
    state = statusLine(state, `step ${i}`);
  }
  const done = reduce(state, {
    type: "run_complete",
    stopReason: "end_turn",
    usage: { inputTokens: 0, outputTokens: 0 },
    durationMs: 0,
    model: "m",
    contextPercent: 0,
  });
  expect(done.settled).toHaveLength(MAX_SETTLED_ITEMS);
  expect(done.settled.at(-1)).toMatchObject({ kind: "run_summary" });
});

test("live text archived by a tool call respects the settled cap", () => {
  let state = initialState({ model: "m", cwd: "/demo" });
  for (let i = 0; i < MAX_SETTLED_ITEMS + 5; i += 1) {
    state = statusLine(state, `step ${i}`);
  }
  state = reduce(state, { type: "assistant_text_delta", text: "looking" });
  state = reduce(state, {
    type: "tool_call",
    call: { name: "read", args: { path: "a.ts" } },
  });
  expect(state.settled).toHaveLength(MAX_SETTLED_ITEMS);
  expect(state.settled.at(-1)).toMatchObject({
    kind: "assistant",
    text: "looking",
  });
});

test("notices respect the settled cap", () => {
  let state = initialState({ model: "m", cwd: "/demo" });
  for (let i = 0; i < MAX_SETTLED_ITEMS + 5; i += 1) {
    state = statusLine(state, `step ${i}`);
  }
  state = notice(state, "network lost", "warn");
  expect(state.settled).toHaveLength(MAX_SETTLED_ITEMS);
  expect(state.settled.at(-1)).toMatchObject({ text: "network lost" });
});

test("settleRun respects the settled cap when live items settle", () => {
  let state = initialState({ model: "m", cwd: "/demo" });
  for (let i = 0; i < MAX_SETTLED_ITEMS + 5; i += 1) {
    state = statusLine(state, `step ${i}`);
  }
  state = reduce(state, { type: "assistant_text_delta", text: "answer" });
  const settled = settleRun(state);
  expect(settled.settled).toHaveLength(MAX_SETTLED_ITEMS);
  expect(settled.settled.at(-1)).toMatchObject({
    kind: "assistant",
    text: "answer",
  });
});

test("run_start returns the viewport to the live tail", () => {
  const scrolled = {
    ...initialState({ model: "m", cwd: "/demo" }),
    viewport: { offset: 4 },
  };
  const started = reduce(scrolled, { type: "run_start" });
  expect(started.viewport.offset).toBe(0);
  expect(started.run.phase).toBe("thinking");
});
