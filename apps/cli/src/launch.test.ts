import { expect, test } from "bun:test";
import { launchDecision } from "./launch";

const tty = { stdin: true, stdout: true };
const pipe = { stdin: false, stdout: false };

test("a terminal with no task opens the TUI with no initial prompt", () => {
  expect(
    launchDecision(
      {
        classic: false,
        task: "",
        promptFile: undefined,
        outputFormat: undefined,
      },
      tty,
    ),
  ).toEqual({ useTui: true });
});

test("a terminal task opens the TUI with that task as the initial prompt", () => {
  expect(
    launchDecision(
      {
        classic: false,
        task: "fix the bug",
        promptFile: undefined,
        outputFormat: undefined,
      },
      tty,
    ),
  ).toEqual({ useTui: true, initialPrompt: "fix the bug" });
});

test("non-terminal streams stay on the classic path", () => {
  expect(
    launchDecision(
      {
        classic: false,
        task: "fix the bug",
        promptFile: undefined,
        outputFormat: undefined,
      },
      pipe,
    ),
  ).toEqual({ useTui: false });
});

test("classic, output format, and prompt file stay one-shot", () => {
  const base = {
    task: "fix the bug",
    promptFile: undefined,
    outputFormat: undefined,
  };
  expect(launchDecision({ ...base, classic: true }, tty)).toEqual({
    useTui: false,
  });
  expect(
    launchDecision({ ...base, classic: false, outputFormat: "json" }, tty),
  ).toEqual({
    useTui: false,
  });
  expect(
    launchDecision({ ...base, classic: false, promptFile: "task.md" }, tty),
  ).toEqual({ useTui: false });
});
