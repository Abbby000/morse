import { readFileSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { describe, expect, test } from "bun:test";
import {
  foldSession,
  parseSessionJsonl,
  stableStringify,
  verifyReplay,
  verifyState,
} from "./replay.ts";

const fixturePath = join(
  import.meta.dir,
  "..",
  "evals",
  "fixtures",
  "session-v1.jsonl",
);

function fixtureEvents() {
  return parseSessionJsonl(readFileSync(fixturePath, "utf8"), fixturePath);
}

describe("session replay", () => {
  test("two folds of the fixture produce identical JSON", () => {
    const events = fixtureEvents();
    const first = foldSession(events);
    const second = foldSession(events);
    expect(stableStringify(first)).toBe(stableStringify(second));
    const verification = verifyReplay(events);
    expect(verification.ok).toBe(true);
    expect(verification.problems).toEqual([]);
    expect(stableStringify(verification.state)).toBe(stableStringify(first));
  });

  test("the fixture folds to its recorded envelope sequence", () => {
    const state = foldSession(fixtureEvents());
    expect(state.eventCount).toBe(4);
    expect(state.kinds).toEqual([
      "session.create",
      "turn.submit",
      "approval.respond",
      "ledger.get",
    ]);
    expect(state.byKind).toEqual({
      "approval.respond": 1,
      "ledger.get": 1,
      "session.create": 1,
      "turn.submit": 1,
    });
    expect(state.cwd).toBe("/demo");
    expect(state.lastId).toBe(4);
    expect(state.runComplete).toBeNull();
  });

  test("a recorded final run_complete survives the fold and verifies", () => {
    const recorded = {
      type: "run_complete",
      stopReason: "end_turn",
      model: "demo-model",
      durationMs: 12,
    };
    const events = parseSessionJsonl(
      [
        JSON.stringify({ type: "run_start" }),
        JSON.stringify({ type: "usage", usage: { input: 3, output: 2 } }),
        JSON.stringify(recorded),
      ].join("\n"),
      "journal.jsonl",
    );
    const state = foldSession(events);
    expect(state.runComplete).toEqual(recorded);
    expect(verifyReplay(events).ok).toBe(true);
  });

  test("a state that drops the recorded run_complete fails verification", () => {
    const events = parseSessionJsonl(
      '{"type":"run_complete","stopReason":"end_turn"}\n',
      "journal.jsonl",
    );
    const tampered = { ...foldSession(events), runComplete: null };
    const problems = verifyState(events, tampered);
    expect(problems.length).toBeGreaterThan(0);
    expect(problems.join("\n")).toContain("runComplete");
  });

  test("stableStringify sorts keys at every depth", () => {
    expect(stableStringify({ b: 1, a: { d: 2, c: 3 } })).toBe(
      '{"a":{"c":3,"d":2},"b":1}',
    );
    expect(stableStringify([{ b: 1, a: 2 }, null])).toBe(
      '[{"a":2,"b":1},null]',
    );
  });

  test("malformed lines name the source and line", () => {
    expect(() =>
      parseSessionJsonl('{"type":"run_start"}\n{', "bad.jsonl"),
    ).toThrow("bad.jsonl:2");
    expect(() => parseSessionJsonl("[1,2]", "bad.jsonl")).toThrow(
      "bad.jsonl:1",
    );
  });
});

const LEDGER = {
  evidence: [
    {
      id: "e1",
      kind: "command",
      subject: "tests",
      summary: "bun test",
      at: 10,
      exitCode: 0,
      provenance: { source: "bash", trust: "tool-data" },
    },
  ],
  mutations: {},
  claims: [
    {
      id: "c1",
      type: "tests_pass",
      subject: "tests",
      evidenceIds: ["e1"],
      provenance: { source: "model", trust: "model-generated" },
    },
  ],
};

function journalWithLedger(verification: string): string {
  return [
    JSON.stringify({ type: "run_start" }),
    JSON.stringify({
      type: "run_complete",
      stopReason: "end_turn",
      verification,
      verificationLedger: LEDGER,
    }),
  ].join("\n");
}

function tamperedJournal(verification: string): string {
  return [
    JSON.stringify({ type: "run_start" }),
    JSON.stringify({
      type: "run_complete",
      stopReason: "end_turn",
      verification,
      verificationLedger: { ...LEDGER, claims: [] },
    }),
  ].join("\n");
}

test("a recorded verification status consistent with its ledger verifies", () => {
  const result = verifyReplay(
    parseSessionJsonl(journalWithLedger("verified"), "journal.jsonl"),
  );
  expect(result.ok).toBe(true);
  expect(result.problems).toEqual([]);
});

test("a tampered verification status fails the ledger replay", () => {
  const result = verifyReplay(
    parseSessionJsonl(tamperedJournal("verified"), "journal.jsonl"),
  );
  expect(result.ok).toBe(false);
  expect(result.problems.join("\n")).toContain(
    "does not match the ledger replay",
  );
});

test("a recorded status without a ledger is a problem", () => {
  const events = parseSessionJsonl(
    JSON.stringify({ type: "run_complete", verification: "verified" }),
    "journal.jsonl",
  );
  const result = verifyReplay(events);
  expect(result.ok).toBe(false);
  expect(result.problems.join("\n")).toContain("no verificationLedger");
});

test("the CLI exits 1 on a tampered ledger fixture", () => {
  const dir = mkdtempSync(join(tmpdir(), "morse-replay-"));
  const path = join(dir, "tampered.jsonl");
  writeFileSync(path, tamperedJournal("verified"));
  const result = spawnSync(
    process.execPath,
    ["run", join(import.meta.dir, "replay.ts"), "--session", path, "--verify"],
    { encoding: "utf8" },
  );
  expect(result.status).toBe(1);
  expect(result.stderr).toContain("does not match the ledger replay");
});
