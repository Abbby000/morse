import { describe, expect, test } from "bun:test";
import {
  branchLabel,
  displayPath,
  formatCount,
  formatDuration,
  formatTokenColumn,
  formatTokens,
  formatTurnTokens,
  truncate,
  truncateToWidth,
} from "./format";

describe("format", () => {
  test("durations stay short and readable", () => {
    expect(formatDuration(400)).toBe("0.4s");
    expect(formatDuration(4200)).toBe("4.2s");
    expect(formatDuration(42_000)).toBe("42s");
    expect(formatDuration(64_000)).toBe("1m 04s");
    expect(formatDuration(-5)).toBe("0.0s");
  });

  test("long runs switch from minutes to hours", () => {
    expect(formatDuration(3_600_000)).toBe("1h 00m 00s");
    expect(formatDuration(3_661_000)).toBe("1h 01m 01s");
    expect(formatDuration(64_000)).toBe("1m 04s");
    expect(formatDuration(Number.NaN)).toBe("0.0s");
  });

  test("token counts are abbreviated", () => {
    expect(formatTokens(0)).toBe("0");
    expect(formatTokens(999)).toBe("999");
    expect(formatTokens(1234)).toBe("1.2k");
    expect(formatTokens(1_234_567)).toBe("1.2M");
  });

  test("turn tokens use the grok short ladder", () => {
    expect(formatTurnTokens(0)).toBe("0");
    expect(formatTurnTokens(999)).toBe("999");
    expect(formatTurnTokens(1234)).toBe("1.23k");
    expect(formatTurnTokens(12345)).toBe("12.3k");
    expect(formatTurnTokens(123456)).toBe("123k");
    expect(formatTurnTokens(1234567)).toBe("1.23m");
    expect(formatTurnTokens(12345678)).toBe("12.3m");
  });

  test("a token column never asks for a negative pad", () => {
    expect(formatTokenColumn(999, 6)).toBe("   999");
    expect(formatTokenColumn(1_234_567, 6)).toBe("  1.2M");
    expect(formatTokenColumn(1_234_567, 2)).toBe("1.2M");
    expect(formatTokenColumn(42, 0)).toBe("42");
  });

  test("an empty branch reads as detached, grok location line", () => {
    expect(branchLabel("")).toBe("detached");
    expect(branchLabel("  ")).toBe("detached");
    expect(branchLabel("main")).toBe("main");
    expect(branchLabel("feat/x")).toBe("feat/x");
  });

  test("counts choose the right noun", () => {
    expect(formatCount(1, "file", "files")).toBe("1 file");
    expect(formatCount(0, "file", "files")).toBe("0 files");
    expect(formatCount(2, "file", "files")).toBe("2 files");
  });

  test("truncation collapses whitespace and marks the cut", () => {
    expect(truncate("  a   b  ", 10)).toBe("a b");
    expect(truncate("abcdef", 4)).toBe("abc…");
    expect(truncate("abcdef", 1)).toBe("…");
    expect(truncate("abcdef", 0)).toBe("");
  });

  test("truncation counts cells instead of code units", () => {
    expect(truncateToWidth("abcdef", 4)).toBe("abc…");
    expect(truncateToWidth("界界界", 5)).toBe("界界…");
    expect(truncateToWidth("e\u0301abc", 3)).toBe("e\u0301a…");
    expect(truncateToWidth("abc", 10)).toBe("abc");
    expect(truncateToWidth("abc", 0)).toBe("");
  });

  test("plain truncation keeps wide summaries inside their column", () => {
    expect(truncate("界界界", 5)).toBe("界界…");
    expect(truncate("e\u0301abcdef", 3)).toBe("e\u0301a…");
    expect(truncate("  a   b  ", 10)).toBe("a b");
  });

  test("the home directory shortens to a tilde", () => {
    expect(displayPath("C:\\Users\\me\\code", "C:\\Users\\me")).toBe("~/code");
    expect(displayPath("C:\\Users\\me", "C:\\Users\\me")).toBe("~");
    expect(displayPath("C:\\other", "C:\\Users\\me")).toBe("C:/other");
  });

  test("a long path keeps its file name", () => {
    const shown = displayPath(
      "~/very/deep/directory/structure/file.ts",
      "~",
      20,
    );
    expect(shown).toHaveLength(20);
    expect(shown.endsWith("file.ts")).toBe(true);
    expect(shown).toContain("…");
  });
});
