import {
  chmod,
  lstat,
  readdir,
  readFile,
  realpath,
  rename,
  rm,
  stat,
  writeFile,
} from "node:fs/promises";
import { join } from "node:path";
import type { FileSystem } from "@morse/core";

/**
 * Writes are atomic: the new content goes to a temp file in the same
 * directory, takes the old file's mode when it has one, then renames over
 * the target. A failure before the rename leaves the old file intact and
 * no temp file behind.
 */
async function atomicWriteText(path: string, content: string): Promise<void> {
  const temp = `${path}.${crypto.randomUUID()}.tmp`;
  try {
    await writeFile(temp, content, "utf8");
    try {
      const existing = await stat(path);
      await chmod(temp, existing.mode);
    } catch {
      // A new file keeps the default mode; Windows has no POSIX modes.
    }
    await rename(temp, path);
  } catch (cause) {
    await rm(temp, { force: true }).catch(() => undefined);
    throw cause;
  }
}

/** The default `FileSystem`: the `node:fs/promises` surface the tools used. */
export function nodeFileSystem(): FileSystem {
  return {
    readFile,
    writeFile: atomicWriteText,
    lstat,
    readdir,
    realpath,
    join,
    remove: (path) => rm(path, { force: true }),
  };
}
