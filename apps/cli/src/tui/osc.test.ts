import { expect, test } from "bun:test";
import { hyperlink, hyperlinkLabel } from "./osc";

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
