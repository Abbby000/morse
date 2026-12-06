import { readFileSync } from "node:fs";
import { join } from "node:path";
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
