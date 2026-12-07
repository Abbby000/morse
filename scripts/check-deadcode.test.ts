import { expect, test } from "bun:test";
import { countsFromReport } from "./check-deadcode";

test("countsFromReport buckets issues by file and category", () => {
  const report = {
    issues: [
      {
        file: "a.ts",
        exports: [{ name: "x" }, { name: "y" }],
        types: [{ name: "T" }],
        files: [],
      },
      { file: "b.ts", dependencies: [{ name: "dep" }] },
    ],
  };
  expect(countsFromReport(report, undefined)).toEqual({
    "a.ts|exports": 2,
    "a.ts|types": 1,
    "b.ts|dependencies": 1,
  });
});

test("countsFromReport filters to tracked files when asked", () => {
  const report = {
    issues: [
      { file: "a.ts", exports: [{ name: "x" }] },
      { file: "untracked.ts", exports: [{ name: "y" }] },
    ],
  };
  expect(countsFromReport(report, new Set(["a.ts"]))).toEqual({
    "a.ts|exports": 1,
  });
});

test("countsFromReport rejects a malformed report", () => {
  expect(() => countsFromReport({ nope: [] }, undefined)).toThrow(/issues/);
  expect(() => countsFromReport("nope", undefined)).toThrow(/object/);
});
