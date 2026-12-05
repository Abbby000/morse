import { expect, test } from "bun:test";
import { hyperlink, hyperlinkLabel, parseHyperlinks } from "./osc";

test("wraps a label in an OSC 8 link", () => {
  expect(hyperlink("help", "https://example.com")).toBe(
    "\u001b]8;;https://example.com\u0007help\u001b]8;;\u0007",
  );
});

test("strips control bytes that would terminate the sequence", () => {
  expect(hyperlink("help", "https://example.com\u0007evil")).toBe(
    "\u001b]8;;https://example.comevil\u0007help\u001b]8;;\u0007",
  );
});

test("returns the plain label when links are unavailable", () => {
  expect(hyperlinkLabel("https://example.com", false)).toBe(
    "https://example.com",
  );
});

test("a closed OSC 8 link becomes a labelled segment", () => {
  expect(
    parseHyperlinks(
      "see \u001b]8;;https://example.com\u0007help\u001b]8;;\u0007 now",
    ),
  ).toEqual([
    { text: "see " },
    { text: "help", url: "https://example.com" },
    { text: " now" },
  ]);
});

test("malformed OSC 8 links stay literal text", () => {
  const malformed = [
    "\u001b]8;;\u0007empty\u001b]8;;\u0007",
    "\u001b]8;;https://example.com\u0007unclosed",
    "\u001b]8;;https://exa\u0000mple.com\u0007bad\u001b]8;;\u0007",
  ];
  for (const text of malformed) {
    const segments = parseHyperlinks(text);
    expect(segments.every((segment) => segment.url === undefined)).toBe(true);
    expect(segments.map((segment) => segment.text).join("")).toBe(text);
  }
});
