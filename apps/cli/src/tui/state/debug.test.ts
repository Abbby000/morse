import { expect, test } from "bun:test";
import { formatRenderSummary, summarizeRenderTimes } from "./debug";

test("summarizes an empty sample set", () => {
  expect(summarizeRenderTimes([])).toEqual({
    frames: 0,
    averageMs: 0,
    maxMs: 0,
  });
});

test("reports frame count, average, and worst frame", () => {
  const summary = summarizeRenderTimes([2, 4, 6]);
  expect(summary).toEqual({ frames: 3, averageMs: 4, maxMs: 6 });
  expect(formatRenderSummary(summary)).toBe(
    "render 3 frames · avg 4.00ms · max 6.00ms\n",
  );
});
