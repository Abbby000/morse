import type { FileSystem } from "../../ports/fs";

export type WalkEntry = {
  readonly name: string;
  readonly full: string;
  readonly relative: string;
  readonly isDirectory: boolean;
  readonly isLink: boolean;
};

export type WalkOptions = {
  readonly fs: FileSystem;
  readonly root: string;
  readonly maxDepth: number;
  readonly includeHidden: boolean;
  readonly maxEntries?: number | undefined;
};

type MutableEntry = {
  name: string;
  full: string;
  isDirectory: boolean;
  isLink: boolean;
};

/** Walks a directory tree without following links or junctions. */
export async function walkTree(
  options: WalkOptions,
  visit: (entry: WalkEntry) => void | Promise<void>,
): Promise<void> {
  let count = 0;
  const visited = new Set<string>();
  await walk(
    options,
    options.root,
    0,
    visited,
    () => count,
    (next) => {
      count = next;
      return options.maxEntries === undefined || count <= options.maxEntries;
    },
    visit,
  );
}

async function walk(
  options: WalkOptions,
  dir: string,
  level: number,
  visited: Set<string>,
  readCount: () => number,
  canContinue: (count: number) => boolean,
  visit: (entry: WalkEntry) => void | Promise<void>,
): Promise<void> {
  if (level > options.maxDepth) return;
  const real = await options.fs.realpath(dir).catch(() => null);
  if (real === null || visited.has(real)) return;
  visited.add(real);

  const names = await options.fs.readdir(dir);
  const entries: MutableEntry[] = [];
  for (const name of names) {
    if (!options.includeHidden && name.startsWith(".")) continue;
    const full = options.fs.join(dir, name);
    const stat = await options.fs.lstat(full).catch(() => null);
    if (stat === null) continue;
    entries.push({
      name,
      full,
      isDirectory: stat.isDirectory(),
      isLink: stat.isSymbolicLink(),
    });
  }
  entries.sort((a, b) => {
    if (a.isDirectory !== b.isDirectory) return a.isDirectory ? -1 : 1;
    return a.name.localeCompare(b.name, undefined, { sensitivity: "base" });
  });

  for (const entry of entries) {
    if (!canContinue(readCount() + 1)) return;
    const relative = relativePath(options.root, entry.full);
    await visit({ ...entry, relative });
    if (entry.isDirectory && !entry.isLink) {
      await walk(
        options,
        entry.full,
        level + 1,
        visited,
        readCount,
        canContinue,
        visit,
      );
    }
  }
}

function relativePath(root: string, full: string): string {
  const tail = full.slice(root.length);
  return tail.replace(/^[\\/]/, "");
}
