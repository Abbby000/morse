import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "bun:test";
import {
  collectAllFiles,
  findOversized,
  LIMIT_BYTES,
} from "./check-size";

test("findOversized flags large text files and skips binary or missing ones", () => {
  const root = mkdtempSync(join(tmpdir(), "morse-size-"));
  mkdirSync(join(root, "src"), { recursive: true });
  writeFileSync(join(root, "src", "big.ts"), "x".repeat(LIMIT_BYTES + 1));
  writeFileSync(join(root, "src", "small.ts"), "x");
  const binary = Buffer.alloc(LIMIT_BYTES + 1, 0);
  writeFileSync(join(root, "src", "blob.bin"), binary);
  const oversized = findOversized(root, [
    "src/big.ts",
    "src/small.ts",
    "src/blob.bin",
    "src/missing.ts",
  ]);
  expect(oversized).toHaveLength(1);
  expect(oversized[0]?.path).toBe("src/big.ts");
});

test("collectAllFiles walks source trees and skips ignored dirs", () => {
  const root = mkdtempSync(join(tmpdir(), "morse-size-all-"));
  mkdirSync(join(root, "apps", "cli", "src"), { recursive: true });
  mkdirSync(join(root, "apps", "cli", "node_modules", "dep"), {
    recursive: true,
  });
  writeFileSync(join(root, "apps", "cli", "src", "main.ts"), "x");
  writeFileSync(join(root, "apps", "cli", "node_modules", "dep", "i.ts"), "x");
  mkdirSync(join(root, "scripts"), { recursive: true });
  writeFileSync(join(root, "scripts", "ok.ts"), "x");
  const files = collectAllFiles(root);
  expect(files).toContain("apps/cli/src/main.ts");
  expect(files).toContain("scripts/ok.ts");
  expect(files.some((file) => file.includes("node_modules"))).toBe(false);
});
