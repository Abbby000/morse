import { afterAll, beforeAll, expect, test } from "bun:test";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { nodeFileSystem, spawnCommandRunner } from "@morse/adapters-local";
import { absolutePath } from "../agent/types";
import type { ToolContext } from "../agent/types";
import { resolveInside } from "./paths";
import { runTool } from "./index";

let root = "";

function context(): ToolContext {
  return {
    cwd: absolutePath(root),
    shell: "git-bash",
    signal: new AbortController().signal,
    approve: async () => true,
    fs: nodeFileSystem(),
    runner: spawnCommandRunner(),
  };
}

beforeAll(async () => {
  root = await mkdtemp(join(tmpdir(), "morse-paths-"));
  await writeFile(join(root, "inside.txt"), "inside\n", "utf8");
});

afterAll(async () => {
  if (root !== "") await rm(root, { recursive: true, force: true });
});

test("resolveInside rejects an empty path", async () => {
  const result = await resolveInside(root, "");
  expect(result.ok).toBe(false);
  if (!result.ok) expect(result.error).toContain("must not be empty");
});

test("resolveInside rejects a path with a NUL byte", async () => {
  const result = await resolveInside(root, "file\0.txt");
  expect(result.ok).toBe(false);
  if (!result.ok) expect(result.error).toContain("NUL byte");
});

test("resolveInside accepts a relative path inside the root", async () => {
  const result = await resolveInside(root, "inside.txt");
  expect(result.ok).toBe(true);
});

test("the A-02 path rejection holds through the core tool path", async () => {
  const read = await runTool("read", { path: "../outside.txt" }, context());
  expect(read.ok).toBe(false);
  if (!read.ok) expect(read.error).toContain("outside the working directory");

  const write = await runTool(
    "write",
    { files: [{ path: join(root, "..", "escape.txt"), content: "x\n" }] },
    context(),
  );
  expect(write.ok).toBe(false);
});
