import { describe, expect, test } from "bun:test";
import { formatMarkdown } from "./markdown";

describe("formatMarkdown", () => {
  test("headings come back as heading lines", () => {
    const lines = formatMarkdown("## Results\nbody");
    expect(lines.map((line) => line.kind)).toEqual(["heading", "text"]);
    expect(lines[0]?.content).toBe("Results");
  });

  test("fenced blocks mark their inner lines as code", () => {
    const lines = formatMarkdown("```ts\nconst a = 1;\n```");
    expect(lines.map((line) => line.kind)).toEqual(["code", "code", "code"]);
  });
});
