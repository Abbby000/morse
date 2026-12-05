import { expect, test } from "bun:test";
import { resolvePath, RUNTIME_ROOT } from "./fs";

test("a path inside the root is accepted by resolvePath", () => {
  const inside = resolvePath("a.ts");
  expect(inside).not.toBeNull();
});

test("a path outside the root is rejected by resolvePath", () => {
  const outside = resolvePath("../../etc/passwd");
  const absoluteOutside = resolvePath("/etc/passwd");
  expect(outside).toBeNull();
  expect(absoluteOutside).toBeNull();
});

test("RUNTIME_ROOT is set correctly", () => {
  expect(RUNTIME_ROOT).toContain("runtime");
});
