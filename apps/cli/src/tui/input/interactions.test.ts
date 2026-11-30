import { describe, expect, test } from "bun:test";
import { initialState } from "../state";
import type { AppState, KeyLike } from "../types";
import { beginRun, finishRun, handleInput } from ".";

function base(): AppState {
  return initialState({ model: "luna", cwd: "C:/demo" });
}

function withText(text: string, cursor: number): AppState {
  const state = base();
  return { ...state, composer: { ...state.composer, text, cursor } };
}

function press(state: AppState, input: string, key: KeyLike = {}): AppState {
  return handleInput(state, { kind: "key", input, key, now: 1000 });
}

function type(state: AppState, text: string): AppState {
  return press(state, text);
}

describe("interaction improvements", () => {
  test("ctrl+backslash kills from the cursor to the buffer start", () => {
    const state = press(withText("alpha beta", 5), "\\", { ctrl: true });
    expect(state.composer.text).toBe(" beta");
    expect(state.composer.cursor).toBe(0);
  });

  test("alt+t toggles tool calls without touching the draft", () => {
    const state = press(type(base(), "draft"), "t", { meta: true });
    expect(state.ui.showToolCalls).toBe(true);
    expect(state.composer.text).toBe("draft");
    expect(state.effects).toEqual([]);
  });

  test("alt+r toggles reasoning without touching the draft", () => {
    const state = press(type(base(), "draft"), "r", { meta: true });
    expect(state.ui.showReasoning).toBe(true);
    expect(state.composer.text).toBe("draft");
    expect(state.effects).toEqual([]);
  });

  test("ctrl+bracket acts like escape", () => {
    const draft = press(type(base(), "draft"), "\u001b", { ctrl: true });
    expect(draft.composer.text).toBe("");
    expect(draft.composer.cursor).toBe(0);

    const menu = press(type(base(), "/he"), "\u001b", { ctrl: true });
    expect(menu.slash).toBe(null);
    expect(menu.composer.text).toBe("/he");
  });

  test("ctrl+at NUL is a no-op and leaves the slash menu alone", () => {
    const state = press(type(base(), "/he"), "\u0000", { ctrl: true });
    expect(state.composer.text).toBe("/he");
    expect(state.slash).toEqual({ kind: "commands", selected: 0 });
  });

  test("alt+g dismisses the slash menu but keeps the draft", () => {
    const state = press(type(base(), "/he"), "g", { meta: true });
    expect(state.slash).toBe(null);
    expect(state.composer.text).toBe("/he");
  });

  test("tab after a complete slash command appends a space", () => {
    let state = press(type(base(), "/he"), "", { tab: true });
    expect(state.composer.text).toBe("/help");
    state = press(state, "", { tab: true });
    expect(state.composer.text).toBe("/help ");
    expect(state.composer.cursor).toBe(6);
    expect(state.slash).toBe(null);

    const typed = press(type(base(), "/help"), "", { tab: true });
    expect(typed.composer.text).toBe("/help ");
  });

  test("backspace that empties a subcommand prefix closes the menu", () => {
    let state = type(base(), "/theme");
    expect(state.slash?.kind).toBe("subcommands");
    state = type(state, " ");
    expect(state.slash?.kind).toBe("subcommands");
    state = press(state, "", { backspace: true });
    expect(state.composer.text).toBe("/theme");
    expect(state.slash).toBe(null);
  });

  test("up on an empty slash query recalls history when entries exist", () => {
    let state = beginRun(base(), "one");
    state = finishRun(state);
    state = type(state, "/");
    expect(state.slash?.kind).toBe("commands");
    state = press(state, "", { upArrow: true });
    expect(state.composer.text).toBe("one");
    expect(state.slash).toBe(null);
    expect(state.history.draft).toBe("/");

    const noHistory = press(type(base(), "/"), "", { downArrow: true });
    expect(noHistory.composer.text).toBe("/");
    expect(noHistory.slash?.selected).toBe(1);
  });

  test("ctrl+quote inserts the literal quote character", () => {
    const double = press(withText("alpha", 5), '"', { ctrl: true });
    expect(double.composer.text).toBe('alpha"');
    expect(double.composer.cursor).toBe(6);
    const single = press(withText("alpha", 5), "'", { ctrl: true });
    expect(single.composer.text).toBe("alpha'");
  });
});
