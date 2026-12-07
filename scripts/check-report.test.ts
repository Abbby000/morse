import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "bun:test";

const script = join(import.meta.dir, "check-report.ts");

function runWithLedger(text: string): { status: number; stdout: string } {
  const dir = mkdtempSync(join(tmpdir(), "morse-check-report-"));
  const path = join(dir, "ledger.json");
  writeFileSync(path, text);
  const result = spawnSync("bun", ["run", script, path], {
    encoding: "utf8",
  });
  return { status: result.status ?? -1, stdout: result.stdout ?? "" };
}

test("an empty ledger object reports no claims in any section", () => {
  const result = runWithLedger("{}");
  expect(result.status).toBe(0);
  expect(result.stdout).toContain("Verified claims:");
  expect(result.stdout).toContain("Unverified claims:");
  expect(result.stdout).toContain("- none");
});

test("a non-object ledger fails", () => {
  const result = runWithLedger("[1, 2, 3]");
  expect(result.status).not.toBe(0);
});

test("invalid JSON fails", () => {
  const result = runWithLedger("{not json");
  expect(result.status).not.toBe(0);
});
