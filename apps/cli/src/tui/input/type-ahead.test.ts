import { describe, expect, test } from "bun:test";
import { initialState } from "../state/state";
import type { AppState, KeyLike } from "../types";
import { beginRun, finishRun, handleInput } from "./";

function running(): AppState {
  return beginRun(
    initialState({ model: "luna", cwd: "C:/demo" }),
    "first prompt",
  );
}

function press(state: AppState, input: string, key: KeyLike = {}): AppState {
  return handleInput(state, { kind: "key", input, key, now: 1000 });
}

describe("type-ahead during a run", () => {
  test("keystrokes are kept in the draft while the composer is locked", () => {
    const next = press(running(), "hello");
    expect(next.composer.text).toBe("hello");
    expect(next.composer.cursor).toBe(5);
    expect(next.composer.locked).toBe(true);
  });

  test("submitting while running queues the prompt instead of dropping it", () => {
    let state = press(running(), "second prompt");
    state = press(state, "", { return: true });
    expect(state.composer.text).toBe("");
    expect(state.composer.queued).toEqual(["second prompt"]);
    expect(state.effects).toEqual([]);
  });

  test("multiple prompts queue in FIFO order", () => {
    let state = running();
    for (const text of ["two", "three"]) {
      state = press(press(state, text), "", { return: true });
    }
    expect(state.composer.queued).toEqual(["two", "three"]);
  });

  test("finishing a run submits the first queued prompt and keeps the rest", () => {
    let state = running();
    for (const text of ["two", "three"]) {
      state = press(press(state, text), "", { return: true });
    }
    const finished = finishRun(state);
    expect(finished.composer.locked).toBe(false);
    expect(finished.composer.queued).toEqual(["three"]);
    expect(finished.effects).toContainEqual({
      kind: "submit",
      prompt: "two",
    });
  });

  test("the next finish submits the remaining queued prompt", () => {
    let state = running();
    state = press(press(state, "next"), "", { return: true });
    const first = finishRun(state);
    const second = finishRun(beginRun(first, "two"));
    expect(second.effects).toContainEqual({
      kind: "submit",
      prompt: "next",
    });
    expect(second.composer.queued).toEqual([]);
  });

  test("finishing with an empty queue emits no submit effect", () => {
    const finished = finishRun(running());
    expect(finished.composer.queued).toEqual([]);
    expect(finished.effects).toEqual([]);
  });
});
