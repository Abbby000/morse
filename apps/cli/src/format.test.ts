import { expect, test } from "bun:test";
import {
  currentTheme,
  formatTokens,
  resultLines,
  setTheme,
  toolSummary,
  truncate,
} from "./format";

test("toolSummary shows the argument a person cares about", () => {
  expect(toolSummary("read", { path: "a/b.ts" })).toBe("a/b.ts");
  expect(toolSummary("edit", { path: "a/b.ts", oldString: "x" })).toBe(
    "a/b.ts",
  );
  expect(toolSummary("bash", { command: "bun test" })).toBe("bun test");
  expect(toolSummary("list", {})).toBe(".");
  expect(
    toolSummary("write", { files: [{ path: "a.ts", content: "x" }] }),
  ).toBe("a.ts");
});

test("toolSummary falls back to the raw arguments for an unknown tool", () => {
  expect(toolSummary("grep", { pattern: "x" })).toBe('{"pattern":"x"}');
  expect(toolSummary("grep", {})).toBe("");
});

test("resultLines summarizes a read as a line count", () => {
  expect(resultLines("read", { ok: true, output: "  1| a\n  2| b\n" })).toEqual(
    ["2 lines"],
  );
});

test("resultLines keeps the exit code with the bash output", () => {
  expect(
    resultLines("bash", { ok: true, output: "boom\nexit code: 1" }),
  ).toEqual(["boom", "exit code: 1"]);
});

test("resultLines returns the error for a failed tool", () => {
  expect(resultLines("bash", { ok: false, error: "denied" })).toEqual([
    "denied",
  ]);
});

test("truncate keeps a long value on one row", () => {
  const cut = truncate("a".repeat(50), 10);
  expect(cut.length).toBe(10);
  expect(cut.endsWith("…")).toBe(true);
});

test("formatTokens reads like a person would say it", () => {
  expect(formatTokens(999)).toBe("999");
  expect(formatTokens(11260)).toBe("11.3k");
});

test("setTheme changes what the classic renderer draws", () => {
  setTheme("light");
  expect(currentTheme().mode).toBe("light");
  setTheme("dark");
  expect(currentTheme().mode).toBe("dark");
  setTheme("auto");
});
