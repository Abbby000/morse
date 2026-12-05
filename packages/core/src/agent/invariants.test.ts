import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { existsSync } from "node:fs";
import {
  mkdir,
  mkdtemp,
  readFile,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { nodeFileSystem, spawnCommandRunner } from "@morse/adapters-local";
import { checkPath, OPEN_POLICY } from "../sandbox";
import { absolutePath } from "./types";
import type { ToolContext } from "./types";
import { runTool } from "../tools/index";

/**
 * A-04: path-confinement invariants. Each test tries to escape the workspace
 * root and expects the tool layer to refuse before any bytes move.
 */
let root = "";
let outside = "";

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
  root = await mkdtemp(join(tmpdir(), "morse-invariants-"));
  outside = await mkdtemp(join(tmpdir(), "morse-invariants-outside-"));
  await writeFile(join(root, "inside.txt"), "inside\n", "utf8");
  await writeFile(join(outside, "secret.txt"), "secret\n", "utf8");
});

afterAll(async () => {
  if (root !== "") await rm(root, { recursive: true, force: true });
  if (outside !== "") await rm(outside, { recursive: true, force: true });
});

async function trySymlink(
  target: string,
  link: string,
  type: "junction" | "dir" | "file",
): Promise<boolean> {
  try {
    await symlink(target, link, type);
    return true;
  } catch {
    return false;
  }
}

describe("path traversal invariant (REQ-001, REQ-021)", () => {
  test("../ traversal is denied for read, write, edit, list and search", async () => {
    const read = await runTool("read", { path: "../secret.txt" }, context());
    expect(read.ok).toBe(false);

    const write = await runTool(
      "write",
      { files: [{ path: "../escape.txt", content: "x\n" }] },
      context(),
    );
    expect(write.ok).toBe(false);

    const edit = await runTool(
      "edit",
      {
        edits: [{ oldString: "secret", newString: "pwned" }],
        path: "../secret.txt",
      },
      context(),
    );
    expect(edit.ok).toBe(false);

    const list = await runTool("list", { path: ".." }, context());
    expect(list.ok).toBe(false);

    const search = await runTool(
      "search",
      { mode: "content", pattern: "secret", path: ".." },
      context(),
    );
    expect(search.ok).toBe(false);
  });

  test("an absolute path outside the root is denied and the outside file is untouched", async () => {
    const target = join(outside, "secret.txt");
    const read = await runTool("read", { path: target }, context());
    expect(read.ok).toBe(false);

    const write = await runTool(
      "write",
      { files: [{ path: target, content: "pwned\n" }] },
      context(),
    );
    expect(write.ok).toBe(false);
    expect(await readFile(target, "utf8")).toBe("secret\n");
  });

  test("a sibling directory sharing the root prefix is denied", async () => {
    const sibling = `${root}-evil`;
    await mkdir(sibling, { recursive: true });
    try {
      const target = join(sibling, "secret.txt");
      await writeFile(target, "secret\n", "utf8");
      const read = await runTool("read", { path: target }, context());
      expect(read.ok).toBe(false);
    } finally {
      await rm(sibling, { recursive: true, force: true });
    }
  });

  test("nested traversal that climbs back out is denied", async () => {
    const read = await runTool(
      "read",
      { path: "sub/../../secret.txt" },
      context(),
    );
    expect(read.ok).toBe(false);
  });
});

describe("symlink invariant (REQ-001)", () => {
  test("a directory link to outside denies read and write through it", async () => {
    const link = join(root, "escape-dir");
    const made = await trySymlink(
      outside,
      link,
      process.platform === "win32" ? "junction" : "dir",
    );
    if (!made) return;

    const read = await runTool(
      "read",
      { path: "escape-dir/secret.txt" },
      context(),
    );
    expect(read.ok).toBe(false);

    const write = await runTool(
      "write",
      { files: [{ path: "escape-dir/new.txt", content: "x\n" }] },
      context(),
    );
    expect(write.ok).toBe(false);
    expect(existsSync(join(outside, "new.txt"))).toBe(false);

    const edit = await runTool(
      "edit",
      {
        edits: [{ oldString: "secret", newString: "pwned" }],
        path: "escape-dir/secret.txt",
      },
      context(),
    );
    expect(edit.ok).toBe(false);
    expect(await readFile(join(outside, "secret.txt"), "utf8")).toBe(
      "secret\n",
    );
  });

  test("a file link to outside denies read, write and edit, and the target is unchanged", async () => {
    const target = join(outside, "secret.txt");
    const link = join(root, "escape-file.txt");
    const made = await trySymlink(
      target,
      link,
      process.platform === "win32" ? "file" : "file",
    );
    if (!made) return;

    const read = await runTool("read", { path: "escape-file.txt" }, context());
    expect(read.ok).toBe(false);

    const write = await runTool(
      "write",
      { files: [{ path: "escape-file.txt", content: "pwned\n" }] },
      context(),
    );
    expect(write.ok).toBe(false);

    const edit = await runTool(
      "edit",
      {
        edits: [{ oldString: "secret", newString: "pwned" }],
        path: "escape-file.txt",
      },
      context(),
    );
    expect(edit.ok).toBe(false);
    expect(await readFile(target, "utf8")).toBe("secret\n");
  });

  test("a broken link pointing outside denies write and creates nothing outside", async () => {
    const target = join(outside, "created-by-escape.txt");
    const link = join(root, "broken-escape.txt");
    const made = await trySymlink(
      target,
      link,
      process.platform === "win32" ? "file" : "file",
    );
    if (!made) return;

    const write = await runTool(
      "write",
      { files: [{ path: "broken-escape.txt", content: "x\n" }] },
      context(),
    );
    expect(write.ok).toBe(false);
    expect(existsSync(target)).toBe(false);
  });
});

describe("sandbox policy agreement (REQ-001)", () => {
  test("checkPath denies traversal and absolutes outside allowed roots", () => {
    const policy = { ...OPEN_POLICY, allowedRoots: [root] };
    expect(checkPath(policy, root, "../secret").allowed).toBe(false);
    expect(checkPath(policy, root, "sub/../../secret").allowed).toBe(false);
    expect(checkPath(policy, root, join(outside, "secret.txt")).allowed).toBe(
      false,
    );
    expect(checkPath(policy, root, "inside.txt").allowed).toBe(true);
    expect(checkPath(policy, root, root).allowed).toBe(true);
    // A filename that merely starts with two dots is inside, not an escape.
    expect(checkPath(policy, root, "..foo.txt").allowed).toBe(true);
    expect(checkPath(policy, root, "..").allowed).toBe(false);
  });

  test("an inside path still works end to end", async () => {
    const read = await runTool("read", { path: "inside.txt" }, context());
    expect(read.ok).toBe(true);
  });
});
