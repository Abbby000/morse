import { expect, test } from "bun:test";
import { needsApproval, splitSegments } from "./approval";

test("read-only commands run without asking", () => {
  expect(needsApproval("ls -la")).toBe(false);
  expect(needsApproval("git status")).toBe(true);
  expect(needsApproval("cat package.json")).toBe(false);
  expect(needsApproval("grep -r foo src")).toBe(false);
});

test("commands that can execute code always ask", () => {
  expect(needsApproval("bun run build")).toBe(true);
  expect(needsApproval("node script.js")).toBe(true);
  expect(needsApproval("python -c 'print(1)'")).toBe(true);
  expect(needsApproval("rm -rf dist")).toBe(true);
});

test("every segment of a chained command is checked", () => {
  expect(needsApproval("ls && rm -rf dist")).toBe(true);
  expect(needsApproval("ls; rm -rf dist")).toBe(true);
  expect(needsApproval("cat a.txt | grep b")).toBe(false);
  expect(needsApproval("cat a.txt | sh")).toBe(true);
});

test("a quoted operator does not split the command", () => {
  expect(splitSegments(`echo "a && b"`)).toEqual([`echo "a && b"`]);
  expect(splitSegments("ls; cat b")).toEqual(["ls", "cat b"]);
});

test("a leading environment assignment is not the command", () => {
  expect(needsApproval("FOO=bar ls")).toBe(false);
  expect(needsApproval("FOO=bar rm -rf x")).toBe(true);
});
