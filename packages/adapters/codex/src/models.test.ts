import { expect, test } from "bun:test";
import { toModelInfo } from "./models";

test("toModelInfo drops entries without a slug", () => {
  expect(toModelInfo({})).toBeNull();
  expect(toModelInfo({ slug: "" })).toBeNull();
});

test("toModelInfo clamps a negative context window", () => {
  const info = toModelInfo({ slug: "luna", context_window: -5 });
  expect(info?.contextWindow).toBe(0);
});

test("toModelInfo fills display name and keeps reasoning efforts", () => {
  const info = toModelInfo({
    slug: "luna",
    supported_reasoning_levels: [{ effort: "low" }, {}, { effort: "" }],
  });
  expect(info?.displayName).toBe("luna");
  expect(info?.reasoningLevels).toEqual(["low"]);
});
