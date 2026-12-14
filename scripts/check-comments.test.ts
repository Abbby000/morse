import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "bun:test";
import {
  commentCounts,
  commentGrowth,
  countCommentLines,
  sourceFiles,
} from "./check-comments";

test("countCommentLines counts full-line and trailing comments", () => {
  const source = [
    "// a line comment",
    "const a = 1; // a trailing comment",
    "const b = 2;",
    "",
  ].join("\n");
  expect(countCommentLines(source)).toBe(2);
});

test("comment markers inside strings and regexes do not count", () => {
  const source = [
    'const url = "http://example.test/path";',
    "const glob = /a\\/\\/b/;",
    'const block = "/* not a comment */";',
  ].join("\n");
  expect(countCommentLines(source)).toBe(0);
});

test("block comments count, and required markers are exempt", () => {
  const source = [
    "/**",
    " * A module note.",
    " */",
    "// eslint-disable-next-line no-console -- because the CLI prints",
    "// typed-ok: the host supplies the value",
    "export const a = 1;",
  ].join("\n");
  expect(countCommentLines(source)).toBe(3);
});

test("sourceFiles keeps production src files and drops tests", () => {
  const root = mkdtempSync(join(tmpdir(), "morse-comments-files-"));
  mkdirSync(join(root, "packages", "core", "src", "agent"), { recursive: true });
  mkdirSync(join(root, "apps", "cli", "src"), { recursive: true });
  mkdirSync(join(root, "docs"), { recursive: true });
  writeFileSync(join(root, "packages", "core", "src", "agent", "a.ts"), "// x\n");
  writeFileSync(
    join(root, "packages", "core", "src", "agent", "a.test.ts"),
    "// x\n",
  );
  writeFileSync(join(root, "apps", "cli", "src", "main.ts"), "const a = 1;\n");
  writeFileSync(join(root, "docs", "note.ts"), "// x\n");
  expect(sourceFiles(root)).toEqual([
    "apps/cli/src/main.ts",
    "packages/core/src/agent/a.ts",
  ]);
});

test("commentCounts records only files with comments", () => {
  const root = mkdtempSync(join(tmpdir(), "morse-comments-counts-"));
  mkdirSync(join(root, "packages", "core", "src"), { recursive: true });
  writeFileSync(join(root, "packages", "core", "src", "a.ts"), "// one\n// two\n");
  writeFileSync(join(root, "packages", "core", "src", "b.ts"), "const b = 1;\n");
  expect(commentCounts(root)).toEqual({ "packages/core/src/a.ts": 2 });
});

test("growth fails and shrinkage passes", () => {
  const baseline = { "src/a.ts": 2, "src/b.ts": 1 };
  expect(
    commentGrowth(baseline, { "src/a.ts": 2, "src/b.ts": 1 }),
  ).toEqual([]);
  expect(commentGrowth(baseline, { "src/a.ts": 2 })).toEqual([]);
  expect(commentGrowth(baseline, { "src/a.ts": 3, "src/b.ts": 1 })).toEqual([
    "src/a.ts: 3 (baseline 2)",
  ]);
  expect(commentGrowth(baseline, { "src/a.ts": 2, "src/c.ts": 1 })).toEqual([
    "src/c.ts: 1 new (baseline 0)",
  ]);
});
