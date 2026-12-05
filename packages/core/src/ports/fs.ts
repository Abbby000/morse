/**
 * The stat surface the `list` tool consumes: mode checks only, not the rest
 * of node's `Stats`.
 */
export type FileStat = {
  isDirectory(): boolean;
  isSymbolicLink(): boolean;
};

/**
 * The filesystem surface the file tools use. Today's default is
 * `nodeFileSystem()` on `node:fs/promises`; other hosts supply their own.
 */
export interface FileSystem {
  /** Reads a file as bytes; rejects when the file is missing or unreadable. */
  readFile(path: string): Promise<Buffer>;
  /** Writes or replaces a text file. */
  writeFile(path: string, content: string): Promise<void>;
  /** Stats without following symlinks. */
  lstat(path: string): Promise<FileStat>;
  /** Lists directory entry names, hidden included. */
  readdir(path: string): Promise<string[]>;
  /** Resolves symlinks like `node:fs/promises` `realpath`; rejects when it fails. */
  realpath(path: string): Promise<string>;
  /** Joins path segments, the way `node:path` does. */
  join(dir: string, name: string): string;
  /** Removes a file if present. Optional: hosts without it cannot roll back creations. */
  remove?(path: string): Promise<void>;
}
