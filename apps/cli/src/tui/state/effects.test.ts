import { expect, test } from "bun:test";
import { takeEffects, withEffect } from "./effects";
import { initialState } from "./state";
import type { Effect } from "../types";

const effects: readonly Effect[] = [
  { kind: "abort" },
  { kind: "exit" },
  { kind: "resetAgent" },
];

test("withEffect appends to the existing queue", () => {
  const base = initialState({ model: "m", cwd: "/demo" });
  const once = withEffect(base, { kind: "abort" });
  const twice = withEffect(once, { kind: "exit" });
  expect(twice.effects).toEqual([{ kind: "abort" }, { kind: "exit" }]);
});

test("takeEffects splits a batch without losing the remainder", () => {
  const batch = takeEffects(effects, 2);
  expect(batch.pending).toEqual([{ kind: "abort" }, { kind: "exit" }]);
  expect(batch.remaining).toEqual([{ kind: "resetAgent" }]);
});

test("takeEffects clamps negative and oversized counts", () => {
  expect(takeEffects(effects, -1).pending).toEqual([]);
  expect(takeEffects(effects, -1).remaining).toEqual(effects);
  expect(takeEffects(effects, 99).pending).toEqual(effects);
  expect(takeEffects(effects, 99).remaining).toEqual([]);
});
