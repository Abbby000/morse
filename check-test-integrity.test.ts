import { expect, test } from "bun:test";
import {
  checkTestIntegrity,
  countTests,
  type TestManifest,
} from "./check-test-integrity";

const manifest: TestManifest = {
  generatedFrom: "ba909fb",
  files: { "a.test.ts": 3, "b.test.ts": 1 },
};

test("a listed test file that disappears fails the check", () => {
  const violations = checkTestIntegrity(manifest, new Map([["b.test.ts", 1]]));
  expect(violations).toEqual(["a.test.ts: listed test file is missing"]);
});

test("a lowered test count fails the check", () => {
  const violations = checkTestIntegrity(
    manifest,
    new Map([
      ["a.test.ts", 2],
      ["b.test.ts", 1],
    ]),
  );
  expect(violations).toEqual(["a.test.ts: test count fell from 3 to 2"]);
});

test("unchanged files pass, and new files need no manifest entry", () => {
  const violations = checkTestIntegrity(
    manifest,
    new Map([
      ["a.test.ts", 3],
      ["b.test.ts", 5],
      ["brand/new.test.ts", 4],
    ]),
  );
  expect(violations).toEqual([]);
});

test("countTests counts test and it calls, not lookalike words", () => {
  const source = [
    'test("one", () => {})',
    'it("two", () => {})',
    'test.each([[1]])("three", () => {})',
    "const latest = 1;",
    "// a comment mentioning test( is not a test",
  ].join("\n");
  expect(countTests(source)).toBe(3);
  expect(countTests("const x = latest(1);")).toBe(0);
});
