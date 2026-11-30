import { expect, test } from "bun:test";
import { parseArgs } from "./args";

test("parseArgs reads flags, values, and the task", () => {
  const options = parseArgs([
    "--model",
    "gpt",
    "--think",
    "high",
    "--theme",
    "dark",
    "--yes",
    "--reasoning",
    "--watch",
    "--classic",
    "--record",
    "session.jsonl",
    "fix",
    "the",
    "bug",
  ]);

  expect(options).toEqual({
    model: "gpt",
    effort: "high",
    theme: "dark",
    showModels: false,
    help: false,
    doctor: false,
    yes: true,
    reasoning: true,
    watch: true,
    classic: true,
    noAltScreen: false,
    unknownFlags: [],
    record: "session.jsonl",
    replay: undefined,
    session: undefined,
    task: "fix the bug",
  });
});

test("parseArgs accepts replay and doctor without a task", () => {
  const options = parseArgs(["--doctor", "--replay", "a.jsonl"]);
  expect(options.doctor).toBe(true);
  expect(options.replay).toBe("a.jsonl");
  expect(options.task).toBe("");
});

test("parseArgs accepts a session checkpoint path", () => {
  const options = parseArgs(["--session", "state.json"]);
  expect(options.session).toBe("state.json");
});

test("parseArgs accepts --no-alt-screen", () => {
  expect(parseArgs([]).noAltScreen).toBe(false);
  expect(parseArgs(["--no-alt-screen"]).noAltScreen).toBe(true);
});
