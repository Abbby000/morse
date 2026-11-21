import {
  lstat,
  readdir,
  readFile,
  realpath,
  writeFile,
} from "node:fs/promises";
import { join } from "node:path";
import type { FileSystem } from "@morse/core";

/** The default `FileSystem`: the `node:fs/promises` surface the tools used. */
export function nodeFileSystem(): FileSystem {
  return {
    readFile,
    writeFile: (path, content) => writeFile(path, content, "utf8"),
    lstat,
    readdir,
    realpath,
    join,
  };
}
