import { describe, expect, test } from "bun:test";
import { highlightCode, type CodeTone } from "./code-highlight";

const tones = (line: string, language?: string): readonly CodeTone[] =>
  highlightCode(line, language).map((token) => token.tone);

describe("code block highlighting", () => {
  test("tokens always reproduce the original line", () => {
    for (const line of [
      "const answer = 42; // done",
      "def greet(name): return f'hi {name}'",
      'echo "$HOME" # shell',
      "no tokens here",
      "",
    ]) {
      expect(
        highlightCode(line, "ts")
          .map((token) => token.text)
          .join(""),
      ).toBe(line);
    }
  });

  test("typescript keywords, strings, numbers and comments are styled", () => {
    const tokens = highlightCode('const x = "hi" /* no */', "typescript");
    expect(tokens.find((token) => token.text === "const")?.tone).toBe(
      "keyword",
    );
    expect(tokens.find((token) => token.text === '"hi"')?.tone).toBe("string");
    expect(tones("const x = 42; // done", "ts")).toContain("number");
    expect(tones("const x = 42; // done", "ts")).toContain("comment");
  });

  test("language aliases select the right keyword set", () => {
    expect(tones("interface X", "ts")).toContain("keyword");
    expect(tones("interface X", "py")).not.toContain("keyword");
    expect(tones("def f(): pass", "python")).toContain("keyword");
    expect(tones("for x in y; do echo x; done", "bash")).toContain("keyword");
  });

  test("capitalized identifiers are styled as types", () => {
    expect(tones("const agent: Agent", "typescript")).toContain("type");
  });

  test("an unknown language still preserves the line", () => {
    const line = "plain | text 123";
    expect(
      highlightCode(line, "brainfuck")
        .map((t) => t.text)
        .join(""),
    ).toBe(line);
  });
});
