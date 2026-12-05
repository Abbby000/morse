import { expect, test } from "bun:test";
import { assembleContext, estimateTokens } from "./";

test("a higher priority fragment wins under a tight budget", () => {
  const result = assembleContext(
    [
      { id: "low", source: "repo", text: "0123456789", priority: 1 },
      { id: "high", source: "skill", text: "abcdefghij", priority: 9 },
    ],
    3,
  );
  expect(result.included).toEqual(["high"]);
  expect(result.dropped).toEqual(["low"]);
  expect(result.text).toBe("abcdefghij");
});

test("equal priorities use id order", () => {
  const result = assembleContext(
    [
      { id: "b", source: "session", text: "B", priority: 1 },
      { id: "a", source: "session", text: "A", priority: 1 },
    ],
    10,
  );
  expect(result.included).toEqual(["a", "b"]);
  expect(result.text).toBe("A\n\nB");
});

test("token estimate scales with text length", () => {
  expect(estimateTokens("abcd")).toBe(1);
  expect(estimateTokens("abcde")).toBe(2);
});
