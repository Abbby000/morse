import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "bun:test";

const script = join(import.meta.dir, "check-report.ts");

type RunResult = {
  readonly status: number;
  readonly stdout: string;
  readonly stderr: string;
};

function runWithLedger(text: string): RunResult {
  const dir = mkdtempSync(join(tmpdir(), "morse-check-report-"));
  const path = join(dir, "ledger.json");
  writeFileSync(path, text);
  const result = spawnSync(process.execPath, ["run", script, path], {
    encoding: "utf8",
  });
  return {
    status: result.status ?? -1,
    stdout: result.stdout ?? "",
    stderr: result.stderr ?? "",
  };
}

test("an empty ledger prints all four sections with none markers", () => {
  const result = runWithLedger(
    JSON.stringify({ evidence: [], mutations: {}, claims: [] }),
  );
  expect(result.status).toBe(0);
  expect(result.stderr).toBe("");
  expect(result.stdout.trimEnd()).toBe(
    [
      "Verified claims:",
      "- none",
      "Refuted claims:",
      "- none",
      "Stale claims:",
      "- none",
      "Unverified claims:",
      "- none",
    ].join("\n"),
  );
});

test("a populated ledger prints each claim id under its resolved section", () => {
  const ledger = {
    evidence: [
      {
        id: "ev-supported",
        kind: "test",
        subject: "src/a.ts",
        summary: "suite passes",
        at: 10,
      },
      {
        id: "ev-refuted",
        kind: "command",
        subject: "src/b.ts",
        summary: "suite fails",
        at: 10,
        exitCode: 1,
      },
      {
        id: "ev-stale",
        kind: "file",
        subject: "src/c.ts",
        summary: "read before the edit",
        at: 5,
      },
    ],
    mutations: { "src/c.ts": 6 },
    claims: [
      {
        id: "claim-supported",
        type: "behavior",
        subject: "src/a.ts",
        evidenceIds: ["ev-supported"],
      },
      {
        id: "claim-refuted",
        type: "behavior",
        subject: "src/b.ts",
        evidenceIds: ["ev-refuted"],
      },
      {
        id: "claim-stale",
        type: "behavior",
        subject: "src/c.ts",
        evidenceIds: ["ev-stale"],
      },
      {
        id: "claim-unverified",
        type: "behavior",
        subject: "src/d.ts",
        evidenceIds: [],
      },
    ],
  };
  const result = runWithLedger(JSON.stringify(ledger));
  expect(result.status).toBe(0);
  expect(result.stderr).toBe("");
  expect(result.stdout.trimEnd()).toBe(
    [
      "Verified claims:",
      "- claim-supported (src/a.ts)",
      "Refuted claims:",
      "- claim-refuted (src/b.ts)",
      "Stale claims:",
      "- claim-stale (src/c.ts)",
      "Unverified claims:",
      "- claim-unverified (src/d.ts)",
    ].join("\n"),
  );
});

test("a non-object ledger is rejected with a clear error", () => {
  for (const text of ["null", "[1, 2, 3]", '"text"']) {
    const result = runWithLedger(text);
    expect(result.status).not.toBe(0);
    expect(result.stdout).toBe("");
    expect(result.stderr).toContain("ledger file must contain a JSON object");
  }
});

test("invalid JSON is rejected with a clear parse error", () => {
  const result = runWithLedger("{not json");
  expect(result.status).not.toBe(0);
  expect(result.stdout).toBe("");
  expect(result.stderr).toContain("JSON");
});
