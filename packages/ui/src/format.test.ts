import { describe, expect, test } from "bun:test";
import {
  displayPath,
  formatCount,
  formatDuration,
  formatTokens,
  truncate,
} from "./format";

describe("format", () => {
  test("durations stay short and readable", () => {
    expect(formatDuration(400)).toBe("0.4s");
    expect(formatDuration(4200)).toBe("4.2s");
    expect(formatDuration(42_000)).toBe("42s");
    expect(formatDuration(64_000)).toBe("1m 04s");
    expect(formatDuration(-5)).toBe("0.0s");
  });

  test("token counts are abbreviated", () => {
    expect(formatTokens(0)).toBe("0");
    expect(formatTokens(999)).toBe("999");
    expect(formatTokens(1234)).toBe("1.2k");
    expect(formatTokens(1_234_567)).toBe("1.2M");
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
