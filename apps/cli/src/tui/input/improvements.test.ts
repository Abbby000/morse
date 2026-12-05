import { expect, test } from "bun:test";
import { initialState } from "../state/state";
import type { AppState, KeyLike } from "../types";
import { handleInput } from "./";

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

test("ctrl+delete (CSI 3;5~) removes the word after the cursor", () => {
  const state = press(withText("alpha beta", 5), "\u001b[3;5~");
  expect(state.composer.text).toBe("alpha");
  expect(state.composer.cursor).toBe(5);
});

test("alt+delete (CSI 3;3~) removes the word after the cursor", () => {
  const state = press(withText("alpha beta", 5), "\u001b[3;3~");
  expect(state.composer.text).toBe("alpha");
  expect(state.composer.cursor).toBe(5);
});

test("ctrl+home (CSI 1;5H) jumps to the buffer start", () => {
  const state = press(withText("first\nsecond\nthird", 18), "\u001b[1;5H");
  expect(state.composer.cursor).toBe(0);
});

test("ctrl+end (CSI 1;5F) jumps to the buffer end", () => {
  const state = press(withText("first\nsecond", 0), "\u001b[1;5F");
  expect(state.composer.cursor).toBe(12);
});

test("shift+tab walks the slash selection backwards", () => {
  let state = press(base(), "/");
  state = press(state, "", { downArrow: true });
  state = press(state, "", { downArrow: true });
  expect(state.slash?.selected).toBe(2);
  state = press(state, "", { tab: true, shift: true });
  expect(state.slash?.selected).toBe(1);
  state = press(state, "", { tab: true, shift: true });
  expect(state.slash?.selected).toBe(0);
});

test("ctrl+g dismisses the slash menu but keeps the draft", () => {
  const dismissed = press(press(base(), "/he"), "g", { ctrl: true });
  expect(dismissed.slash).toBe(null);
  expect(dismissed.composer.text).toBe("/he");

  const noMenu = press(withText("draft", 5), "g", { ctrl: true });
  expect(noMenu.slash).toBe(null);
  expect(noMenu.composer.text).toBe("draft");
});

test("ctrl+j inserts a newline instead of submitting", () => {
  const state = press(press(base(), "first"), "j", { ctrl: true });
  expect(state.composer.text).toBe("first\n");
  expect(state.composer.cursor).toBe(6);
  expect(state.effects).toEqual([]);

  const linefeed = press(withText("x", 1), "\n", { ctrl: true });
  expect(linefeed.composer.text).toBe("x\n");
});

test("ctrl+space accepts the highlighted slash item", () => {
  let state = press(base(), "/");
  state = press(state, "", { downArrow: true });
  expect(state.slash?.selected).toBe(1);
  state = press(state, " ", { ctrl: true });
  expect(state.composer.text).toBe("/help");
});
