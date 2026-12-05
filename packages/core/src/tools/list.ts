import { z } from "zod";
import type { Tool } from "../agent/types";
import type { FileSystem } from "../ports/fs";
import { resolveInside } from "./paths";

const ListArgsSchema = z.strictObject({
  path: z.string().min(1).optional(),
  depth: z.number().int().min(1).max(20).optional(),
  includeHidden: z.boolean().optional(),
});

type ListArgs = z.infer<typeof ListArgsSchema>;

const DEFAULT_DEPTH = 3;
const MAX_LINES = 500;

type Entry = {
  name: string;
  full: string;
  isDirectory: boolean;
  isLink: boolean;
};

export const listTool: Tool<ListArgs> = {
  name: "list",
  description:
    "List a directory as an indented tree, directories before files. Symlinks and Windows junctions are listed but never followed, so the walk cannot loop. depth caps how many levels below the target are listed (default 3). Entries whose name starts with a dot are skipped unless includeHidden is true.",
  schema: ListArgsSchema,
  async execute(args, ctx) {
    const resolved = await resolveInside(
      ctx.cwd,
      args.path ?? ".",
      ctx.sandbox,
    );
    if (!resolved.ok) return { ok: false, error: resolved.error };
    const target = resolved.path;
    const depth = args.depth ?? DEFAULT_DEPTH;
    const includeHidden = args.includeHidden ?? false;

    const lines: string[] = [];
    try {
      const root = await ctx.fs.lstat(target);
      if (root.isSymbolicLink()) {
        return {
          ok: false,
          error: `${target} is a symlink or junction, not a directory.`,
        };
      }
      if (!root.isDirectory()) {
        return { ok: false, error: `${target} is not a directory.` };
      }
      await walk(
        ctx.fs,
        target,
        0,
        depth - 1,
        includeHidden,
        lines,
        new Set<string>(),
      );
    } catch (cause) {
      return { ok: false, error: describeFsError(cause, target) };
    }

    const truncated = lines.length > MAX_LINES;
    const shown = truncated ? lines.slice(0, MAX_LINES) : lines;
    if (shown.length === 0) return { ok: true, output: `${target} is empty.` };

    const body = shown.join("\n");
    return truncated
      ? {
          ok: true,
          output: `${body}\n[listing truncated at ${MAX_LINES} lines]`,
        }
      : { ok: true, output: body };
  },
};

async function walk(
  fs: FileSystem,
  dir: string,
  level: number,
  maxLevel: number,
  includeHidden: boolean,
  lines: string[],
  visited: Set<string>,
): Promise<void> {
  if (level > maxLevel) return;

  const real = await fs.realpath(dir).catch(() => null);
  if (real === null) return;
  if (visited.has(real)) return;
  visited.add(real);

  const names = await fs.readdir(dir);
  const entries: Entry[] = [];
  for (const name of names) {
    if (!includeHidden && name.startsWith(".")) continue;
    const full = fs.join(dir, name);
    const stat = await fs.lstat(full).catch(() => null);
    if (stat === null) continue;
    entries.push({
      name,
      full,
      isDirectory: stat.isDirectory(),
      isLink: stat.isSymbolicLink(),
    });
  }

  entries.sort((a, b) => {
    const aDir = a.isDirectory ? 0 : 1;
    const bDir = b.isDirectory ? 0 : 1;
    if (aDir !== bDir) return aDir - bDir;
    return a.name.localeCompare(b.name, undefined, { sensitivity: "base" });
  });

  const indent = "  ".repeat(level);
  for (const entry of entries) {
    if (lines.length > MAX_LINES) return;
    if (entry.isLink) {
      lines.push(`${indent}${entry.name}@`);
      continue;
    }
    if (entry.isDirectory) {
      lines.push(`${indent}${entry.name}/`);
      await walk(
        fs,
        entry.full,
        level + 1,
        maxLevel,
        includeHidden,
        lines,
        visited,
      );
      continue;
    }
    lines.push(`${indent}${entry.name}`);
  }
}

function describeFsError(cause: unknown, target: string): string {
  const code = (cause as NodeJS.ErrnoException | undefined)?.code;
  if (code === "ENOENT") return `no such directory: ${target}`;
  if (code === "EACCES" || code === "EPERM")
    return `permission denied: ${target}`;
  if (cause instanceof Error) return `${target}: ${cause.message}`;
  return `${target}: ${String(cause)}`;
}
