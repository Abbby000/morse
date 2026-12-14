import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "bun:test";
import {
  missingReadmes,
  readmeGrowth,
  srcFolders,
} from "./check-readmes";

function tree(): string {
  const root = mkdtempSync(join(tmpdir(), "morse-readmes-"));
  mkdirSync(join(root, "apps", "cli", "src", "tui", "input"), {
    recursive: true,
  });
  mkdirSync(join(root, "packages", "core", "src", "agent"), { recursive: true });
  mkdirSync(join(root, "packages", "core", "src", "agent", "node_modules"), {
    recursive: true,
  });
  mkdirSync(join(root, "docs"), { recursive: true });
  writeFileSync(join(root, "apps", "cli", "src", "tui", "README.md"), "# tui\n");
  writeFileSync(join(root, "packages", "core", "src", "agent", "README.md"), "#\n");
  return root;
}

test("srcFolders finds each src tree and its subfolders, skipping node_modules", () => {
  const root = tree();
  expect(srcFolders(root)).toEqual([
    "apps/cli/src",
    "apps/cli/src/tui",
    "apps/cli/src/tui/input",
    "packages/core/src",
    "packages/core/src/agent",
  ]);
});

test("missingReadmes reports each folder without a README", () => {
  const root = tree();
  expect(missingReadmes(root)).toEqual({
    "apps/cli/src": 1,
    "apps/cli/src/tui/input": 1,
    "packages/core/src": 1,
  });
});

test("growth fails and shrinkage passes", () => {
  const baseline = { "apps/cli/src": 1 };
  expect(readmeGrowth(baseline, { "apps/cli/src": 1 })).toEqual([]);
  expect(readmeGrowth(baseline, {})).toEqual([]);
  expect(readmeGrowth(baseline, { "apps/cli/src": 1, "apps/new/src": 1 })).toEqual(
    ["apps/new/src: 1 new (baseline 0)"],
  );
});
