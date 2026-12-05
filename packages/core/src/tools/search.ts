import { z } from "zod";
import type { Tool } from "../agent/types";
import { resolveInside } from "./paths";
import { describeFsError, looksBinary, stripBom } from "./textfile";
import { walkTree, type WalkEntry } from "./traverse";

const ContentSearchArgs = z.strictObject({
  mode: z.literal("content"),
  pattern: z.string().min(1),
  path: z.string().min(1).optional(),
  glob: z.string().optional(),
  caseSensitive: z.boolean().optional(),
  depth: z.number().int().min(1).max(20).optional(),
  limit: z.number().int().min(1).max(200).optional(),
});

const FileSearchArgs = z.strictObject({
  mode: z.literal("files"),
  pattern: z.string().min(1),
  path: z.string().min(1).optional(),
  caseSensitive: z.boolean().optional(),
  depth: z.number().int().min(1).max(20).optional(),
  limit: z.number().int().min(1).max(200).optional(),
});

const SearchArgsSchema = z.discriminatedUnion("mode", [
  ContentSearchArgs,
  FileSearchArgs,
]);

type SearchArgs = z.infer<typeof SearchArgsSchema>;

const DEFAULT_LIMIT = 100;
const DEFAULT_DEPTH = 3;

export const searchTool: Tool<SearchArgs> = {
  name: "search",
  description:
    "Search the workspace. Use mode 'content' for a literal text pattern and mode 'files' for a glob over file names. The path defaults to the working directory. depth caps how many directory levels are walked, and hidden entries are skipped. Binary files are skipped. Results are literal matches, capped at limit lines or paths.",
  schema: SearchArgsSchema,
  async execute(args, ctx) {
    const resolved = await resolveInside(
      ctx.cwd,
      args.path ?? ".",
      ctx.sandbox,
    );
    if (!resolved.ok) return { ok: false, error: resolved.error };
    const root = resolved.path;
    const limit = args.limit ?? DEFAULT_LIMIT;
    const depth = args.depth ?? DEFAULT_DEPTH;
    const caseSensitive = args.caseSensitive ?? false;

    const stat = await ctx.fs.lstat(root).catch(() => null);
    if (stat === null) return { ok: false, error: `no such path: ${root}` };

    const files: WalkEntry[] = [];
    if (stat.isDirectory()) {
      await walkTree(
        {
          fs: ctx.fs,
          root,
          maxDepth: depth - 1,
          includeHidden: false,
          maxEntries: 2000,
        },
        (entry) => {
          if (!entry.isDirectory && !entry.isLink) files.push(entry);
        },
      );
    } else {
      const name = root.split(/[\\/]/).at(-1) ?? root;
      files.push({
        name,
        full: root,
        relative: name,
        isDirectory: false,
        isLink: stat.isSymbolicLink(),
      });
    }

    if (args.mode === "files") {
      const matcher = globMatcher(args.pattern, caseSensitive);
      const matches = files
        .filter((file) => matcher(file.relative) || matcher(file.name))
        .slice(0, limit)
        .map((file) => displayPath(file.relative));
      return searchResult(
        matches,
        limit,
        `no files match ${JSON.stringify(args.pattern)}`,
      );
    }

    const needle = caseSensitive ? args.pattern : args.pattern.toLowerCase();
    const glob =
      args.glob === undefined ? undefined : globMatcher(args.glob, false);
    const lines: string[] = [];
    for (const file of files) {
      if (ctx.signal.aborted) throw new Error("search aborted");
      if (glob !== undefined && !glob(file.relative)) continue;
      let bytes: Buffer;
      try {
        bytes = await ctx.fs.readFile(file.full);
      } catch (cause) {
        return { ok: false, error: describeFsError(cause, file.full) };
      }
      if (looksBinary(bytes)) continue;
      const text = stripBom(bytes.toString("utf8")).text;
      const rows = text.split("\n");
      for (let index = 0; index < rows.length; index += 1) {
        const row = rows[index] ?? "";
        const haystack = caseSensitive ? row : row.toLowerCase();
        if (!haystack.includes(needle)) continue;
        lines.push(
          `${displayPath(file.relative)}:${index + 1}: ${row.trimEnd()}`,
        );
        if (lines.length >= limit) break;
      }
      if (lines.length >= limit) break;
    }
    return searchResult(
      lines,
      limit,
      `no matches for ${JSON.stringify(args.pattern)}`,
    );
  },
};

function searchResult(lines: string[], limit: number, empty: string) {
  if (lines.length === 0) return { ok: true as const, output: empty };
  if (lines.length < limit)
    return { ok: true as const, output: lines.join("\n") };
  return {
    ok: true as const,
    output: `${lines.join("\n")}\n[search truncated at ${limit} results]`,
  };
}

function displayPath(path: string): string {
  return path.replace(/\\/g, "/");
}

function globMatcher(
  pattern: string,
  caseSensitive: boolean,
): (value: string) => boolean {
  const normalized = pattern.replace(/\\/g, "/");
  let source = "^";
  for (const char of normalized) {
    if (char === "*") source += ".*";
    else if (char === "?") source += ".";
    else source += char.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  }
  source += "$";
  const regex = new RegExp(source, caseSensitive ? "" : "i");
  return (value) => regex.test(value.replace(/\\/g, "/"));
}
