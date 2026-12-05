import { expect, test } from "bun:test";
import { makeId } from "./ids";
import { initialState, statusLine } from "./state/state";

test("makeId stays unique across many calls in one tick", () => {
  const ids = new Set(Array.from({ length: 2000 }, () => makeId()));
  expect(ids.size).toBe(2000);
});

test("status lines keep unique react keys through a long session", () => {
  let state = initialState({ model: "m", cwd: "/demo" });
  for (let i = 0; i < 500; i += 1) {
    state = statusLine(state, `step ${i}`);
  }
  const ids = state.settled.map((item) => item.id);
  expect(new Set(ids).size).toBe(ids.length);
});
