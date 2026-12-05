import { expect, test } from "bun:test";
import { stableStringify } from "./stable-json";

test("stableStringify sorts object keys", () => {
  expect(stableStringify({ b: 1, a: 2 })).toBe('{"a":2,"b":1}');
});

test("stableStringify distinguishes undefined from null", () => {
  expect(stableStringify(undefined)).toBe("undefined");
  expect(stableStringify(null)).toBe("null");
  expect(stableStringify({ a: undefined })).toBe('{"a":undefined}');
});
