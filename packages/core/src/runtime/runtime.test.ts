import { afterAll, beforeAll, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { isPathInside, resolveInside, resolvePath } from "./fs";

let root = "";

beforeAll(async () => {
  root = await mkdtemp(join(tmpdir(), "morse-runtime-"));
});

afterAll(async () => {
  if (root !== "") await rm(root, { recursive: true, force: true });
});

test("a path inside the root is accepted by resolvePath", () => {
  expect(resolvePath(root, "a.ts")).toBe(join(root, "a.ts"));
  expect(isPathInside(root, join(root, "a.ts"))).toBe(true);
  expect(isPathInside(root, root)).toBe(true);
});

test("a path outside the root is rejected by resolvePath", () => {
  expect(resolvePath(root, "../../etc/passwd")).toBeNull();
  expect(resolvePath(root, "/etc/passwd")).toBeNull();
  expect(isPathInside(root, join(root, "..", "elsewhere"))).toBe(false);
});

test("resolveInside accepts a new file whose parent exists inside the root", async () => {
  const ok = await resolveInside(root, "file.ts");
  expect(ok.ok).toBe(true);
  if (ok.ok) expect(ok.path).toBe(join(root, "file.ts"));

  // A missing parent inside the root is refused with guidance, not created.
  const missingParent = await resolveInside(root, join("new", "file.ts"));
  expect(missingParent.ok).toBe(false);
});

test("resolveInside rejects traversal, empty and NUL paths through the runtime", async () => {
  for (const bad of ["../outside.ts", "", "file\0.txt"]) {
    const result = await resolveInside(root, bad);
    expect(result.ok).toBe(false);
  }
});
