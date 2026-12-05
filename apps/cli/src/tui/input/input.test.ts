import { describe, expect, test } from "bun:test";
import { APPROVAL_ORDER } from "../approval-labels";
import { initialState, notice, reduce } from "../state/state";
import type { AppState, KeyLike } from "../types";
import { beginRun, finishRun, handleInput } from "./";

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

function base(): AppState {
  return initialState({ model: "luna", cwd: "C:/demo", models: MODELS });
}

function press(
  state: AppState,
  input: string,
  key: KeyLike = {},
  now = 1000,
): AppState {
  return handleInput(state, { kind: "key", input, key, now });
}

function typeText(state: AppState, text: string): AppState {
  return press(state, text);
}

function drainEffects(state: AppState): AppState {
  return { ...state, effects: [] };
}

function submit(state: AppState, text: string): AppState {
  return press(typeText(state, text), "\r", { return: true });
}

function systemText(state: AppState): string {
  return state.settled
    .map((item) => (item.kind === "system" ? item.text : ""))
    .join("\n");
}

function approvalState(): AppState {
  const state = base();
  return {
    ...state,
    approval: {
      id: "approval",
      request: { command: "rm -rf build", cwd: "C:/demo" },
      selected: 0,
      choices: APPROVAL_ORDER,
    },
  };
}

describe("input core", () => {
  test("home, end, ctrl+a, and ctrl+e move the cursor", () => {
    let state = typeText(base(), "hello world");
    state = press(state, "", { home: true });
    state = typeText(state, "!");
    expect(state.composer.text).toBe("!hello world");
    expect(state.composer.cursor).toBe(1);

    state = press(state, "", { end: true });
    state = typeText(state, "?");
    expect(state.composer.text).toBe("!hello world?");
    expect(state.composer.cursor).toBe(13);

    state = press(state, "a", { ctrl: true });
    expect(state.composer.cursor).toBe(0);
    state = press(state, "e", { ctrl: true });
    expect(state.composer.cursor).toBe(13);
  });

  test("ctrl+k and ctrl+u kill in the right direction", () => {
    let state = typeText(base(), "hello world");
    state = press(state, "a", { ctrl: true });
    for (let index = 0; index < 5; index += 1) {
      state = press(state, "", { rightArrow: true });
    }
    expect(state.composer.cursor).toBe(5);
    state = press(state, "k", { ctrl: true });
    expect(state.composer.text).toBe("hello");
    expect(state.composer.cursor).toBe(5);
    state = press(state, "u", { ctrl: true });
    expect(state.composer.text).toBe("");
    expect(state.composer.cursor).toBe(0);
  });

  test("word movement and deletion work from the cursor", () => {
    let state = typeText(base(), "fix dirty bugs");
    state = press(state, "", { ctrl: true, leftArrow: true });
    expect(state.composer.cursor).toBe(10);
    state = press(state, "", { ctrl: true, backspace: true });
    expect(state.composer.text).toBe("fix bugs");
    expect(state.composer.cursor).toBe(4);

    state = press(state, "b", { meta: true });
    expect(state.composer.cursor).toBe(0);
    state = press(state, "f", { meta: true });
    expect(state.composer.cursor).toBe(3);
  });

  test("forward delete removes the character after the cursor", () => {
    let state = typeText(base(), "abc");
    state = press(state, "a", { ctrl: true });
    state = press(state, "", { delete: true });
    expect(state.composer.text).toBe("bc");
    expect(state.composer.cursor).toBe(0);
  });

  test("paste arrives as one normalized insert", () => {
    const state = handleInput(base(), {
      kind: "paste",
      text: "one\r\ntwo\n",
      now: 1000,
    });
    expect(state.composer.text).toBe("one\ntwo");
    expect(state.composer.cursor).toBe(7);
  });

  test("alt+enter inserts a newline instead of submitting", () => {
    const state = press(
      typeText(base(), "first line"),
      "\r",
      { return: true, meta: true },
      1000,
    );
    expect(state.effects).toEqual([]);
    expect(state.composer.text).toBe("first line\n");
    expect(state.composer.cursor).toBe(11);
  });

  test("alt+enter sent as escape linefeed inserts a newline", () => {
    // Ink reports `ESC LF` as ctrl+meta+j.
    const state = press(
      typeText(base(), "first line"),
      "j",
      { ctrl: true, meta: true },
      1000,
    );
    expect(state.effects).toEqual([]);
    expect(state.composer.text).toBe("first line\n");
    expect(state.composer.cursor).toBe(11);
  });

  test("ctrl+enter inserts a newline instead of submitting", () => {
    const state = press(
      typeText(base(), "first line"),
      "\r",
      { return: true, ctrl: true },
      1000,
    );
    expect(state.effects).toEqual([]);
    expect(state.composer.text).toBe("first line\n");
    expect(state.composer.cursor).toBe(11);
  });

  test("ctrl+r toggles reasoning without touching the draft", () => {
    const state = press(typeText(base(), "draft"), "r", { ctrl: true }, 1000);
    expect(state.ui.showReasoning).toBe(true);
    expect(state.composer.text).toBe("draft");
    expect(state.effects).toEqual([]);
  });

  test("history parks a draft and accepts an edited recalled line", () => {
    let state = beginRun(base(), "one");
    state = finishRun(state);
    state = beginRun(state, "two");
    state = finishRun(state);
    state = typeText(state, "draft");

    state = press(state, "", { upArrow: true });
    expect(state.composer.text).toBe("two");
    expect(state.history.draft).toBe("draft");
    expect(state.history.mode).toBe("recalled");
    if (state.history.mode === "recalled") expect(state.history.index).toBe(1);

    state = press(state, "", { downArrow: true });
    expect(state.composer.text).toBe("draft");
    expect(state.history.mode).toBe("draft");

    state = press(state, "", { upArrow: true });
    state = typeText(state, "!");
    expect(state.composer.text).toBe("two!");
    expect(state.history.mode).toBe("draft");
    expect(state.history.draft).toBe("two!");

    state = press(state, "", { downArrow: true });
    expect(state.composer.text).toBe("two!");
  });

  test("unknown slash commands never reach the agent", () => {
    const state = submit(base(), "/foo");
    expect(state.effects).toEqual([]);
    expect(systemText(state)).toContain("unknown command /foo");
  });

  test("tab completes a unique slash command from the typed prefix", () => {
    let state = typeText(base(), "/he");
    state = press(state, "", { tab: true });
    expect(state.composer.text).toBe("/help");

    state = typeText(base(), "/co");
    state = press(state, "", { tab: true });
    expect(state.composer.text).toBe("/connect");
  });

  test("tab inserts the highlighted command when the prefix is ambiguous", () => {
    let state = typeText(base(), "/");
    expect(state.slash).toEqual({ kind: "commands", selected: 0 });
    state = press(state, "", { tab: true });
    expect(state.composer.text).toBe("/reset");

    const missing = typeText(base(), "/zz");
    expect(missing.slash).toBe(null);
    expect(press(missing, "", { tab: true }).composer.text).toBe("/zz");
  });

  test("slash menu filters and arrow keys move the selection", () => {
    let state = typeText(base(), "/");
    expect(state.slash?.selected).toBe(0);
    state = press(state, "", { downArrow: true });
    expect(state.slash?.selected).toBe(1);
    state = press(state, "", { upArrow: true });
    expect(state.slash?.selected).toBe(0);

    state = typeText(state, "conn");
    expect(state.slash?.selected).toBe(0);
    state = press(state, "", { downArrow: true });
    expect(state.slash?.selected).toBe(0);

    state = typeText(state, "zz");
    expect(state.slash).toBe(null);
    expect(state.slash).toBe(null);
    expect(typeText(typeText(base(), "/he"), " ").slash).toBe(null);
  });

  test("enter runs the highlighted command and escape dismisses the menu", () => {
    const chosen = press(
      press(typeText(base(), "/"), "", { downArrow: true }),
      "",
      {
        return: true,
      },
    );
    expect(systemText(chosen)).toContain("/help");

    const dismissed = press(typeText(base(), "/he"), "", { escape: true });
    expect(dismissed.composer.text).toBe("/he");
    expect(dismissed.slash).toBe(null);
  });

  test("enter on a parent command opens its submenu instead of running it", () => {
    let state = typeText(base(), "/");
    state = press(state, "", { downArrow: true });
    state = press(state, "", { downArrow: true });
    state = press(state, "", { downArrow: true });
    expect(state.slash?.selected).toBe(3);

    const opened = press(state, "", { return: true });
    expect(opened.composer.text).toBe("/theme ");
    expect(opened.slash).toEqual({
      kind: "subcommands",
      parent: "/theme",
      selected: 0,
    });
    expect(opened.effects).toEqual([]);
  });

  test("theme submenu applies the highlighted theme", () => {
    let state = typeText(base(), "/theme");
    expect(state.slash).toEqual({
      kind: "subcommands",
      parent: "/theme",
      selected: 0,
    });
    state = press(state, "", { downArrow: true });
    expect(state.slash?.selected).toBe(1);
    state = press(state, "", { return: true });
    expect(state.effects).toEqual([{ kind: "setTheme", theme: "light" }]);
    expect(state.ui.theme).toBe("light");
    expect(systemText(state)).not.toContain("theme set to light");
  });

  test("status submenu chooses a detail view", () => {
    let state = typeText(base(), "/status");
    expect(state.slash).toEqual({
      kind: "subcommands",
      parent: "/status",
      selected: 0,
    });
    state = press(state, "", { downArrow: true });
    state = press(state, "", { downArrow: true });
    expect(state.slash?.selected).toBe(2);
    state = press(state, "", { return: true });
    expect(systemText(state)).toContain("in /");
    expect(systemText(state)).toContain("out");
  });

  test("the model submenu applies the highlighted model", () => {
    let state = typeText(base(), "/models");
    expect(state.slash).toEqual({
      kind: "subcommands",
      parent: "/models",
      selected: 0,
    });
    state = press(state, "", { return: true });
    expect(state.effects).toEqual([
      { kind: "useModel", ref: "openai/gpt-5", effort: undefined },
    ]);
    expect(systemText(state)).not.toContain("using openai/gpt-5");
  });

  test("the variant submenu selects a model before its thinking level", () => {
    let state = typeText(base(), "/variants");
    expect(state.slash).toEqual({
      kind: "subcommands",
      parent: "/variants",
      selected: 0,
    });
    state = press(state, "", { return: true });
    expect(state.composer.text).toBe("/variants openai/gpt-5 ");
    expect(state.slash).toEqual({
      kind: "variants",
      model: "openai/gpt-5",
      selected: 0,
    });

    state = press(state, "", { downArrow: true });
    expect(state.slash?.selected).toBe(1);
    state = press(state, "", { return: true });
    expect(state.effects).toEqual([
      { kind: "useModel", ref: "openai/gpt-5", effort: "medium" },
    ]);
  });

  test("a bare theme command no longer prints a theme list", () => {
    let state = typeText(base(), "/theme");
    state = press(state, "", { escape: true });
    state = press(state, "\r", { return: true });
    expect(systemText(state)).not.toContain("themes:");
    expect(systemText(state)).not.toContain("expects a theme");
  });

  test("tab completion works while a run is active", () => {
    const running: AppState = {
      ...base(),
      run: { ...base().run, phase: "thinking" },
      composer: { ...base().composer, text: "/he", locked: true },
    };
    const completed = press(running, "", { tab: true });
    expect(completed.composer.text).toBe("/help");
    expect(completed.effects).toEqual([]);
  });

  test("help is a readable list and theme changes emit an effect", () => {
    const help = submit(base(), "/help");
    expect(systemText(help)).toContain("\n");
    expect(systemText(help)).toContain("/reset");
    expect(systemText(help)).toContain("/theme [subcommand]");
    expect(systemText(help)).toContain("/models [model]");
    expect(systemText(help)).toContain("/variants [model] [variant]");
    expect(systemText(help)).not.toContain("[dark|light|auto]");

    const theme = submit(base(), "/theme light");
    expect(theme.ui.theme).toBe("light");
    expect(theme.effects).toEqual([{ kind: "setTheme", theme: "light" }]);
  });

  test("status reports the session and reset clears it", () => {
    const status = submit(base(), "/status");
    expect(systemText(status)).toContain("model luna");
    expect(systemText(status)).toContain("cwd C:/demo");

    const dirty = notice(base(), "old message", "warn");
    const reset = submit(dirty, "/reset");
    expect(reset.settled).toEqual([]);
    expect(reset.effects).toEqual([{ kind: "resetAgent" }]);
  });

  test("connect commands reach the host effect", () => {
    const state = submit(base(), "/connect status");
    expect(state.effects).toEqual([
      { kind: "connectCommand", text: "/connect status" },
    ]);
  });

  test("return during a run queues prompts but keeps commands", () => {
    const running: AppState = {
      ...base(),
      run: { ...base().run, phase: "thinking" },
      composer: { ...base().composer, text: "again", locked: true },
    };
    const ignored = press(running, "\r", { return: true });
    expect(ignored.effects).toEqual([]);
    expect(ignored.composer.text).toBe("");
    expect(ignored.composer.queued).toEqual(["again"]);

    const command = (text: string): AppState => ({
      ...running,
      composer: { ...running.composer, text },
    });
    expect(press(command("/exit"), "\r", { return: true }).effects).toEqual([
      { kind: "exit" },
    ]);
    expect(
      systemText(press(command("/status"), "\r", { return: true })),
    ).toContain("model luna");
    expect(
      systemText(press(command("/help"), "\r", { return: true })),
    ).toContain("/reset");
    expect(
      press(command("/theme light"), "\r", { return: true }).effects,
    ).toEqual([{ kind: "setTheme", theme: "light" }]);
    expect(
      press(command("/connect status"), "\r", { return: true }).effects,
    ).toEqual([{ kind: "connectCommand", text: "/connect status" }]);

    expect(press(command("/reset"), "\r", { return: true }).effects).toEqual(
      [],
    );
  });

  test("first ctrl+c aborts and second exits", () => {
    let state = press(base(), "c", { ctrl: true }, 1000);
    expect(state.effects).toEqual([{ kind: "abort" }]);
    expect(state.ui.lastInterruptAt).toBe(1000);
    state = press(drainEffects(state), "c", { ctrl: true }, 1500);
    expect(state.effects).toEqual([{ kind: "exit" }]);
  });

  test("escape interrupts an active run and stays clear-draft when idle", () => {
    const idle = press(
      typeText(base(), "draft"),
      "\u001b",
      { escape: true },
      1000,
    );
    expect(idle.composer.text).toBe("");
    expect(idle.effects).toEqual([]);

    const running: AppState = {
      ...base(),
      run: { ...base().run, phase: "thinking" },
      composer: { ...base().composer, locked: true },
    };
    const interrupted = press(running, "\u001b", { escape: true }, 1000);
    expect(interrupted.effects).toEqual([{ kind: "abort" }]);
    expect(interrupted.ui.lastInterruptAt).toBe(1000);
  });

  test("ctrl+d exits on an empty idle composer but deletes when editing", () => {
    expect(press(base(), "d", { ctrl: true }, 1000).effects).toEqual([
      { kind: "exit" },
    ]);
    const typed = typeText(base(), "abc");
    const editing: AppState = {
      ...typed,
      composer: { ...typed.composer, cursor: 0 },
    };
    const edited = press(editing, "d", { ctrl: true }, 1000);
    expect(edited.effects).toEqual([]);
    expect(edited.composer.text).toBe("bc");
  });

  test("approval keys route to the right choice", () => {
    expect(press(approvalState(), "1", {}, 1000).effects).toEqual([
      {
        kind: "resolveApproval",
        id: "approval",
        choice: "allow_once",
        remember: false,
        command: "rm -rf build",
      },
    ]);
    expect(press(approvalState(), "a", {}, 1000).effects).toEqual([
      {
        kind: "resolveApproval",
        id: "approval",
        choice: "allow_session",
        remember: true,
        command: "rm -rf build",
      },
    ]);
    expect(press(approvalState(), "", { escape: true }, 1000).effects).toEqual([
      {
        kind: "resolveApproval",
        id: "approval",
        choice: "deny",
        remember: false,
        command: "rm -rf build",
      },
    ]);
  });

  test("approval arrow keys move the selection", () => {
    let state = press(approvalState(), "", { rightArrow: true });
    expect(state.approval?.selected).toBe(1);
    state = press(state, "\r", { return: true });
    expect(state.effects).toEqual([
      {
        kind: "resolveApproval",
        id: "approval",
        choice: "allow_session",
        remember: true,
        command: "rm -rf build",
      },
    ]);
  });

  test("page keys scroll the transcript within bounds", () => {
    const state = notice(notice(base(), "one", "warn"), "two", "warn");
    expect(state.viewport.offset).toBe(0);
    expect(press(state, "", { pageUp: true }).viewport.offset).toBe(1);
    expect(press(state, "", { pageDown: true }).viewport.offset).toBe(0);
    expect(press(base(), "", { pageUp: true }).viewport.offset).toBe(0);
  });

  test("run summaries are outside the scroll range", () => {
    const completed = reduce(
      notice(notice(base(), "one", "warn"), "two", "warn"),
      {
        type: "run_complete",
        stopReason: "end_turn",
        usage: { inputTokens: 0, outputTokens: 0 },
        durationMs: 0,
        model: "luna",
        contextPercent: 0,
      },
    );
    const first = press(completed, "", { pageUp: true });
    const second = press(first, "", { pageUp: true });
    expect(first.viewport.offset).toBe(1);
    expect(second.viewport.offset).toBe(2);
    expect(press(second, "", { pageUp: true }).viewport.offset).toBe(2);
  });

  test("a new run returns to the live transcript tail", () => {
    const state = notice(base(), "old", "warn");
    const scrolled = press(state, "", { pageUp: true });
    expect(scrolled.viewport.offset).toBe(1);
    expect(beginRun(scrolled, "new question").viewport.offset).toBe(0);
  });
});
