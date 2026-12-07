import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "bun:test";
import {
  buildSnapshot,
  extractCliFlags,
  extractServerRoutes,
  snapshotDiff,
} from "./check-api-snapshot";

test("extractCliFlags collects sorted long flags", () => {
  const source = [
    '["--model", assign],',
    '["--dry-run", on],',
    '["--model", again],',
    'errors.push("--model expects a value");',
  ].join("\n");
  expect(extractCliFlags(source)).toEqual(["--dry-run", "--model"]);
});

test("extractServerRoutes reads literals and templated paths with methods", () => {
  const source = [
    'const RUNS_PATH = /^\\/sessions\\/([^/]+)\\/runs$/;',
    'const CHECKPOINTS_PATH = /^\\/sessions\\/([^/]+)\\/checkpoints(?:\\/([^/]+))?$/;',
    'if (request.method === "GET" && path === "/health") {}',
    "const runs = RUNS_PATH.exec(path);",
    'if (runs !== null && request.method === "POST") {}',
    "const checkpoints = CHECKPOINTS_PATH.exec(path);",
    'if (request.method === "GET") {}',
    'if (request.method === "DELETE") {}',
    'if (request.method === "POST" && path === "/sessions") {}',
  ].join("\n");
  expect(extractServerRoutes(source)).toEqual([
    "DELETE /sessions/:param/checkpoints",
    "DELETE /sessions/:param/checkpoints/:param",
    "GET /health",
    "GET /sessions/:param/checkpoints",
    "GET /sessions/:param/checkpoints/:param",
    "POST /sessions",
    "POST /sessions/:param/checkpoints",
    "POST /sessions/:param/checkpoints/:param",
    "POST /sessions/:param/runs",
  ]);
});

test("snapshotDiff reports nested changes with dotted paths", () => {
  const before = { exports: { "pkg-a": { ".": "./src/index.ts" } } };
  const after = { exports: { "pkg-a": { ".": "./src/main.ts" } } };
  const diffs = snapshotDiff(before, after);
  expect(diffs).toHaveLength(1);
  expect(diffs[0]).toContain("exports.pkg-a");
  expect(snapshotDiff(before, before)).toEqual([]);
});

test("buildSnapshot reads exports, flags, and routes from a tree", () => {
  const root = mkdtempSync(join(tmpdir(), "morse-api-"));
  mkdirSync(join(root, "packages", "core"), { recursive: true });
  writeFileSync(
    join(root, "packages", "core", "package.json"),
    JSON.stringify({
      name: "@morse/core",
      exports: { ".": "./src/index.ts", "./runtime": "./src/agent/runtime.ts" },
    }),
  );
  mkdirSync(join(root, "apps", "cli", "src"), { recursive: true });
  writeFileSync(
    join(root, "apps", "cli", "src", "args.ts"),
    '["--quiet", on]\n',
  );
  mkdirSync(join(root, "apps", "server", "src"), { recursive: true });
  writeFileSync(
    join(root, "apps", "server", "src", "router.ts"),
    'if (request.method === "GET" && path === "/health") {}\n',
  );
  const snapshot = buildSnapshot(root);
  expect(snapshot.cliFlags).toEqual(["--quiet"]);
  expect(snapshot.serverRoutes).toEqual(["GET /health"]);
  expect(Object.keys(snapshot.exports)).toEqual(["@morse/core"]);
});
