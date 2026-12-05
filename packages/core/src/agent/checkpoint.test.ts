import { afterAll, beforeAll, expect, test } from "bun:test";
import { existsSync } from "node:fs";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { nodeFileSystem, spawnCommandRunner } from "@morse/adapters-local";
import type { FileSystem } from "../ports/fs";
import { createMutationCheckpoint } from "./checkpoint";
import { absolutePath } from "./types";
import type { ToolContext } from "./types";
import { runTool } from "../tools/index";

let root = "";

function context(fs: FileSystem = nodeFileSystem()): ToolContext {
  return {
    cwd: absolutePath(root),
    shell: "git-bash",
    signal: new AbortController().signal,
    approve: async () => true,
    fs,
    runner: spawnCommandRunner(),
  };
}

beforeAll(async () => {
  root = await mkdtemp(join(tmpdir(), "morse-checkpoint-"));
});

afterAll(async () => {
  if (root !== "") await rm(root, { recursive: true, force: true });
});

test("rollback restores the snapshot content of an existing file", async () => {
  const target = join(root, "existing.txt");
  await writeFile(target, "original\n", "utf8");

  const checkpoint = createMutationCheckpoint(nodeFileSystem());
  await checkpoint.snapshot(target);
  await nodeFileSystem().writeFile(target, "changed\n");
  await checkpoint.rollback();

  expect(await readFile(target, "utf8")).toBe("original\n");
});

test("rollback removes a file that did not exist at snapshot time", async () => {
  const target = join(root, "created.txt");
  const checkpoint = createMutationCheckpoint(nodeFileSystem());
  await checkpoint.snapshot(target);
  await nodeFileSystem().writeFile(target, "new\n");
  expect(existsSync(target)).toBe(true);

  await checkpoint.rollback();
  expect(existsSync(target)).toBe(false);
});

test("the first snapshot wins when a path is snapshotted twice", async () => {
  const target = join(root, "twice.txt");
  await writeFile(target, "first\n", "utf8");

  const checkpoint = createMutationCheckpoint(nodeFileSystem());
  await checkpoint.snapshot(target);
  await writeFile(target, "second\n", "utf8");
  await checkpoint.snapshot(target);
  await writeFile(target, "third\n", "utf8");

  await checkpoint.rollback();
  expect(await readFile(target, "utf8")).toBe("first\n");
});

test("a failed multi-file write leaves earlier files at their checkpoint", async () => {
  await writeFile(join(root, "keep.txt"), "keep-original\n", "utf8");
  const base = nodeFileSystem();
  const failing: FileSystem = {
    ...base,
    writeFile: async (path, content) => {
      if (path.endsWith("bad.txt")) throw new Error("disk full");
      return base.writeFile(path, content);
    },
  };

  const result = await runTool(
    "write",
    {
      files: [
        { path: "keep.txt", content: "keep-changed\n" },
        { path: "bad.txt", content: "never lands\n" },
      ],
    },
    context(failing),
  );

  expect(result.ok).toBe(false);
  expect(await readFile(join(root, "keep.txt"), "utf8")).toBe(
    "keep-original\n",
  );
  expect(existsSync(join(root, "bad.txt"))).toBe(false);
});

test("a failed edit write restores the original bytes", async () => {
  await writeFile(join(root, "edit.txt"), "alpha\n", "utf8");
  const base = nodeFileSystem();
  const failing: FileSystem = {
    ...base,
    writeFile: async () => {
      throw new Error("disk full");
    },
  };

  const result = await runTool(
    "edit",
    {
      path: "edit.txt",
      edits: [{ oldString: "alpha", newString: "beta" }],
    },
    context(failing),
  );

  expect(result.ok).toBe(false);
  expect(await readFile(join(root, "edit.txt"), "utf8")).toBe("alpha\n");
});
