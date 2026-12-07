import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "bun:test";
import {
  buildGraph,
  cycleCounts,
  parseImports,
  sampleCycle,
  stronglyConnected,
} from "./check-cycles";

test("parseImports splits type and value edges", () => {
  const source = [
    'import type { A } from "./a";',
    'import { b } from "./b";',
    'import blip, { type C, d } from "./c";',
    'export type { E } from "./e";',
    'export { f } from "./f";',
    'import "./side";',
    'const g = await import("./g");',
  ].join("\n");
  expect(parseImports(source)).toEqual([
    { specifier: "./a", kind: "type" },
    { specifier: "./b", kind: "value" },
    { specifier: "./c", kind: "value" },
    { specifier: "./e", kind: "type" },
    { specifier: "./f", kind: "value" },
    { specifier: "./side", kind: "value" },
    { specifier: "./g", kind: "value" },
  ]);
});

test("stronglyConnected finds mutual cycles and self-loops only", () => {
  const edges = new Map<string, readonly string[]>([
    ["a", ["b"]],
    ["b", ["a", "c"]],
    ["c", []],
    ["d", ["d"]],
    ["e", ["f"]],
    ["f", []],
  ]);
  const groups = stronglyConnected(
    ["a", "b", "c", "d", "e", "f"],
    edges,
  )
    .map((group) => [...group].sort())
    .sort((x, y) => x.join(",").localeCompare(y.join(",")));
  expect(groups).toEqual([
    ["a", "b"],
    ["d"],
  ]);
});

test("sampleCycle renders a concrete loop", () => {
  const edges = new Map<string, readonly string[]>([
    ["a", ["b"]],
    ["b", ["a"]],
  ]);
  const cycle = sampleCycle(["a", "b"], edges);
  expect(cycle).toContain(" -> ");
  expect(cycle.startsWith("a")).toBe(true);
  expect(cycle.endsWith("a")).toBe(true);
});

test("buildGraph resolves workspace exports and counts the cycle", () => {
  const root = mkdtempSync(join(tmpdir(), "morse-cycles-"));
  const src = join(root, "packages", "x", "src");
  mkdirSync(src, { recursive: true });
  writeFileSync(
    join(root, "packages", "x", "package.json"),
    JSON.stringify({
      name: "@morse/x",
      exports: { ".": "./src/index.ts" },
    }),
  );
  writeFileSync(join(src, "index.ts"), 'import { b } from "./b";\nexport const a = b;\n');
  writeFileSync(join(src, "b.ts"), 'import { a } from "@morse/x";\nexport const b = a;\n');
  writeFileSync(join(src, "c.ts"), 'import type { a } from "./index";\nexport const c = 1;\n');
  const files = ["packages/x/src/index.ts", "packages/x/src/b.ts", "packages/x/src/c.ts"];
  const graph = buildGraph(root, files);
  expect(cycleCounts(graph)).toEqual({
    "packages/x/src/b.ts,packages/x/src/index.ts": 1,
  });
});
