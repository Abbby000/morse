import { expect, test } from "bun:test";
import { absolutePath } from "./types";

test("absolutePath accepts POSIX, Windows drive, and UNC forms", () => {
  const accepted = [
    "/work/project",
    "C:/work/project",
    "C:\\work\\project",
    "\\\\server\\share\\project",
  ];
  for (const value of accepted) {
    expect(String(absolutePath(value))).toBe(value);
  }
});

test("absolutePath rejects relative and drive-relative paths", () => {
  expect(() => absolutePath("relative/project")).toThrow(/absolute/);
  expect(() => absolutePath("C:work")).toThrow(/absolute/);
  expect(() => absolutePath("./here")).toThrow(/absolute/);
  expect(() => absolutePath("")).toThrow(/empty/);
});
