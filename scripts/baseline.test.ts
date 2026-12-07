import { expect, test } from "bun:test";
import {
  compareBaseline,
  countKeys,
  readBaseline,
  serializeBaseline,
} from "./baseline";

test("countKeys tallies repeated keys", () => {
  expect(countKeys(["a|x", "a|x", "b|y"])).toEqual({ "a|x": 2, "b|y": 1 });
});

test("compareBaseline flags growth and new keys, reports shrinkage", () => {
  const baseline = { "a|x": 2, "b|y": 1, "c|z": 3 };
  const current = { "a|x": 3, "b|y": 1, "d|w": 1 };
  const { violations, shrunk } = compareBaseline(baseline, current);
  expect(violations).toEqual([
    "a|x: 3 (baseline 2)",
    "d|w: 1 new (baseline 0)",
  ]);
  expect(shrunk).toEqual(["c|z: baseline 3, now 0"]);
});

test("compareBaseline passes equal counts", () => {
  const counts = { "a|x": 1 };
  expect(compareBaseline(counts, counts)).toEqual({
    violations: [],
    shrunk: [],
  });
});

test("serializeBaseline sorts keys and round-trips through readBaseline", () => {
  const text = serializeBaseline({ "b|y": 1, "a|x": 2 });
  expect(text).toBe('{\n  "a|x": 2,\n  "b|y": 1\n}\n');
  expect(readBaseline(text, "test")).toEqual({ "a|x": 2, "b|y": 1 });
});

test("readBaseline rejects malformed counts", () => {
  expect(() => readBaseline('{"a": -1}', "test")).toThrow(/non-negative/);
  expect(() => readBaseline('{"a": 1.5}', "test")).toThrow(/non-negative/);
  expect(() => readBaseline('{"a": "x"}', "test")).toThrow(/non-negative/);
  expect(() => readBaseline("[1,2]", "test")).toThrow(/JSON object/);
});
