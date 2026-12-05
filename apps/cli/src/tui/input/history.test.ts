import { expect, test } from "bun:test";
import { initialState } from "../state/state";
import type { AppState, HistoryState, KeyLike } from "../types";
import { handleInput } from "./";
import { applyHistory, historyText } from "./history";

function withHistory(entries: readonly string[]): AppState {
  const state = initialState({ model: "m", cwd: "/demo" });
  return {
    ...state,
    history: { entries, draft: "", mode: "draft" },
  };
}

function press(state: AppState, key: KeyLike): AppState {
  return handleInput(state, { kind: "key", input: "", key, now: 1000 });
}

test("up skips whitespace-only history entries", () => {
  let state = withHistory(["one", "   ", "\t", "two"]);
  state = press(state, { upArrow: true });
  expect(state.composer.text).toBe("two");
  state = press(state, { upArrow: true });
  expect(state.composer.text).toBe("one");
  state = press(state, { downArrow: true });
  expect(state.composer.text).toBe("two");
  state = press(state, { downArrow: true });
  expect(state.composer.text).toBe("");
});

test("up leaves the draft alone when every history entry is whitespace", () => {
  const state = withHistory(["  ", "\t"]);
  const next = press(state, { upArrow: true });
  expect(next.composer.text).toBe("");
  expect(next.history).toBe(state.history);
});

test("history keeps the exact edited draft when cycling down from a recalled line", () => {
  const parked: HistoryState = {
    entries: ["one", "two"],
    draft: "  my draft  ",
    mode: "draft",
  };
  const recalled = applyHistory(parked, -1, "  my draft  ");
  expect(historyText(recalled)).toBe("two");

  const down = applyHistory(recalled, 1, "  TWO edited  ");
  expect(historyText(down)).toBe("  TWO edited  ");

  const up = applyHistory(down, -1, "  TWO edited  ");
  const again = applyHistory(up, 1, "  TWO edited  ");
  expect(historyText(again)).toBe("  TWO edited  ");

  const untouched = applyHistory(recalled, 1, "two");
  expect(historyText(untouched)).toBe("  my draft  ");
});
