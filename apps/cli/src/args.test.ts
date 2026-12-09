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
    showVersion: false,
    help: false,
    doctor: false,
    yes: true,
    reasoning: true,
    watch: true,
    classic: true,
    noAltScreen: false,
    cwd: undefined,
    maxTurns: undefined,
    unknownFlags: [],
    errors: [],
    record: "session.jsonl",
    replay: undefined,
    session: undefined,
    promptFile: undefined,
    dryRun: false,
    outputFormat: undefined,
    surface: undefined,
    listTools: false,
    printModel: false,
    quiet: false,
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

test("-m selects the same model as --model", () => {
  expect(parseArgs(["-m", "luna", "fix", "it"]).model).toBe("luna");
  expect(parseArgs(["-m", "luna", "fix", "it"]).task).toBe("fix it");
});

test("-t sets the same effort as --think", () => {
  expect(parseArgs(["-t", "high", "fix", "it"]).effort).toBe("high");
  expect(parseArgs(["-t", "high", "fix", "it"]).task).toBe("fix it");
});

test("-s sets the same checkpoint path as --session", () => {
  expect(parseArgs(["-s", "state.json"]).session).toBe("state.json");
});

test("-c selects the same append-only renderer as --classic", () => {
  expect(parseArgs(["-c"]).classic).toBe(true);
});

test("--cwd keeps the directory out of the task words", () => {
  const options = parseArgs(["--cwd", "/tmp/work", "fix", "it"]);
  expect(options.cwd).toBe("/tmp/work");
  expect(options.task).toBe("fix it");
});

test("--max-turns reads a positive integer", () => {
  expect(parseArgs(["--max-turns", "7", "fix"]).maxTurns).toBe(7);
  expect(parseArgs(["--max-turns", "7", "fix"]).task).toBe("fix");
  expect(parseArgs([]).maxTurns).toBeUndefined();
});

test("-o sets the same recording path as --record", () => {
  expect(parseArgs(["-o", "run.jsonl"]).record).toBe("run.jsonl");
  expect(parseArgs(["-o", "run.jsonl", "fix"]).task).toBe("fix");
});

test("-p sets the same recording path as --replay", () => {
  expect(parseArgs(["-p", "run.jsonl"]).replay).toBe("run.jsonl");
  expect(parseArgs(["-p", "run.jsonl", "fix"]).task).toBe("fix");
});

test("-d runs the same setup check as --doctor", () => {
  expect(parseArgs(["-d"]).doctor).toBe(true);
});

test("-r shows reasoning like --reasoning", () => {
  expect(parseArgs(["-r"]).reasoning).toBe(true);
});

test("-a approves like --yes", () => {
  expect(parseArgs(["-a"]).yes).toBe(true);
});

test("--no-watch turns off a watch set earlier on the command line", () => {
  expect(parseArgs(["--watch", "--no-watch"]).watch).toBe(false);
  expect(parseArgs(["-w", "--no-watch"]).watch).toBe(false);
  expect(parseArgs(["--no-watch", "--watch"]).watch).toBe(true);
});

test("--prompt-file keeps the path out of the task words", () => {
  const options = parseArgs(["--prompt-file", "task.md", "fix", "it"]);
  expect(options.promptFile).toBe("task.md");
  expect(options.task).toBe("fix it");
});

test("--dry-run is parsed before task words", () => {
  expect(parseArgs(["--dry-run"]).dryRun).toBe(true);
  expect(parseArgs(["fix", "it"]).dryRun).toBe(false);
});

test("--list-tools is parsed before task words", () => {
  expect(parseArgs(["--list-tools"]).listTools).toBe(true);
  expect(parseArgs(["fix", "it"]).listTools).toBe(false);
});

test("--print-model is parsed before task words", () => {
  expect(parseArgs(["--print-model"]).printModel).toBe(true);
  expect(parseArgs(["fix", "it"]).printModel).toBe(false);
});

test("--quiet is parsed before task words", () => {
  expect(parseArgs(["--quiet"]).quiet).toBe(true);
  expect(parseArgs(["fix", "it"]).quiet).toBe(false);
});

test("a value flag at the end of the line reports a missing value", () => {
  const options = parseArgs(["--model"]);
  expect(options.model).toBeUndefined();
  expect(options.errors).toEqual(["--model expects a value"]);
});

test("a value flag does not swallow the next flag as its value", () => {
  const options = parseArgs(["--model", "--yes", "fix"]);
  expect(options.model).toBeUndefined();
  expect(options.yes).toBe(true);
  expect(options.task).toBe("fix");
  expect(options.errors).toEqual(["--model expects a value"]);
});

test("--flag=value sets the value", () => {
  const options = parseArgs(["--model=gpt", "--max-turns=3", "fix"]);
  expect(options.model).toBe("gpt");
  expect(options.maxTurns).toBe(3);
  expect(options.task).toBe("fix");
  expect(options.errors).toEqual([]);
});

test("an invalid --max-turns value is an error, not a silent exit", () => {
  expect(parseArgs(["--max-turns=0"]).errors).toEqual([
    "--max-turns expects a positive integer",
  ]);
  expect(parseArgs(["--max-turns", "two"]).errors).toEqual([
    "--max-turns expects a positive integer",
  ]);
  expect(parseArgs(["--max-turns"]).errors).toEqual([
    "--max-turns expects a value",
  ]);
});

test("an invalid --theme value is an error", () => {
  expect(parseArgs(["--theme=dark"]).theme).toBe("dark");
  expect(parseArgs(["--theme=blue"]).errors).toEqual([
    "--theme expects dark, light, or auto",
  ]);
  expect(parseArgs(["--theme="]).errors).toEqual(["--theme expects a value"]);
});

test("a boolean flag given a value is an error and stays unset", () => {
  const options = parseArgs(["--yes=true"]);
  expect(options.yes).toBe(false);
  expect(options.errors).toEqual(["--yes does not take a value"]);
});

test("an unknown short flag is reported, not treated as task text", () => {
  const options = parseArgs(["-z", "fix"]);
  expect(options.unknownFlags).toEqual(["-z"]);
  expect(options.task).toBe("fix");
});

test("a short value flag accepts an attached value", () => {
  const options = parseArgs(["-mgpt", "fix"]);
  expect(options.model).toBe("gpt");
  expect(options.task).toBe("fix");
  expect(options.errors).toEqual([]);
});

test("boolean short flags combine", () => {
  const options = parseArgs(["-yr"]);
  expect(options.yes).toBe(true);
  expect(options.reasoning).toBe(true);
});

test("--output-format accepts plain and json only", () => {
  expect(parseArgs(["--output-format", "plain"]).outputFormat).toBe("plain");
  expect(parseArgs(["--output-format=json"]).outputFormat).toBe("json");
  expect(parseArgs(["--output-format=yaml"]).errors).toEqual([
    "--output-format expects plain or json",
  ]);
});

test("--surface accepts the harness surface names", () => {
  expect(parseArgs(["--surface", "cli", "fix"]).surface).toBe("cli");
  expect(parseArgs(["--surface", "terminal", "fix"]).surface).toBe("terminal");
  expect(parseArgs(["--surface=web", "fix"]).surface).toBe("web");
  expect(parseArgs(["--surface=desktop", "fix"]).surface).toBe("desktop");
  expect(parseArgs(["--surface", "cli", "fix"]).task).toBe("fix");
  expect(parseArgs(["fix"]).surface).toBeUndefined();
});

test("an unknown --surface value is an error and stays unset", () => {
  const options = parseArgs(["--surface", "embed", "fix"]);
  expect(options.surface).toBeUndefined();
  expect(options.errors).toEqual([
    "--surface expects cli, terminal, web, or desktop",
  ]);
  expect(parseArgs(["--surface"]).errors).toEqual([
    "--surface expects a value",
  ]);
});

test("a lone dash is task text, not a flag", () => {
  expect(parseArgs(["-"]).task).toBe("-");
});
