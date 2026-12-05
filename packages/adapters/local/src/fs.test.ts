import { afterAll, beforeAll, expect, test } from "bun:test";
import {
  chmod,
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  rm,
  stat,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { nodeFileSystem } from "./fs";

let root = "";

beforeAll(async () => {
  root = await mkdtemp(join(tmpdir(), "morse-fs-"));
});

afterAll(async () => {
  if (root !== "") await rm(root, { recursive: true, force: true });
});

test("a write preserves CRLF line endings byte for byte", async () => {
  const target = join(root, "crlf.txt");
  await nodeFileSystem().writeFile(target, "one\r\ntwo\r\n");

  const bytes = await readFile(target);
  expect(bytes.equals(Buffer.from("one\r\ntwo\r\n", "utf8"))).toBe(true);
});

test("a write stores text as UTF-8", async () => {
  const target = join(root, "utf8.txt");
  const text = "héllo — ✓\n";
  await nodeFileSystem().writeFile(target, text);

  const bytes = await readFile(target);
  expect(bytes.equals(Buffer.from(text, "utf8"))).toBe(true);
});

test("overwriting replaces the whole content and leaves no temp files", async () => {
  const target = join(root, "replace.txt");
  await writeFile(target, "old content that is longer\n", "utf8");

  await nodeFileSystem().writeFile(target, "new\n");

  expect(await readFile(target, "utf8")).toBe("new\n");
  const names = await readdir(root);
  expect(names.some((name) => name.endsWith(".tmp"))).toBe(false);
});

test("a failed write leaves no temp files behind", async () => {
  const dirAsFile = join(root, "a-directory");
  await writeFile(join(root, "seed.txt"), "seed\n", "utf8");
  await mkdir(dirAsFile, { recursive: true });

  await expect(
    nodeFileSystem().writeFile(dirAsFile, "boom\n"),
  ).rejects.toThrow();

  const names = await readdir(root);
  expect(names.some((name) => name.endsWith(".tmp"))).toBe(false);
});

test("a write keeps the existing file mode", async () => {
  if (process.platform === "win32") return;
  const target = join(root, "mode.txt");
  await writeFile(target, "before\n", "utf8");
  await chmod(target, 0o640);

  await nodeFileSystem().writeFile(target, "after\n");

  expect((await stat(target)).mode & 0o777).toBe(0o640);
  expect(await readFile(target, "utf8")).toBe("after\n");
});
