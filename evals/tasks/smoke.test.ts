import { expect, test } from "bun:test";
import { allTasks } from "./index.ts";
import { smokeTasks } from "./smoke.ts";

test("smoke set includes the write and shell tasks", () => {
  const ids = [
    "plain-answer",
    "read-evidence",
    "code-workspace-read",
    "failed-read-is-refuted",
    "write-and-verify",
    "shell-echo",
  ];
  expect(smokeTasks.map((item) => item.id)).toEqual(ids);
  expect(allTasks.map((item) => item.id)).toEqual(ids);
});

test("write-and-verify writes pinned content and reads it back", () => {
  const task = smokeTasks.find((item) => item.id === "write-and-verify");
  const calls = task?.script.flatMap((turn) => turn.calls ?? []) ?? [];
  expect(calls.map((call) => call.name)).toEqual(["write", "read"]);
  expect(calls.map((call) => ("args" in call ? call.args : undefined))).toEqual(
    [
      { files: [{ path: "report.txt", content: "eval-write-ok\n" }] },
      { path: "report.txt" },
    ],
  );
});

test("shell-echo runs one echo command", () => {
  const task = smokeTasks.find((item) => item.id === "shell-echo");
  const calls = task?.script.flatMap((turn) => turn.calls ?? []) ?? [];
  expect(calls.map((call) => call.name)).toEqual(["bash"]);
  expect(calls.map((call) => ("args" in call ? call.args : undefined))).toEqual(
    [{ command: "echo eval-shell-ok" }],
  );
});
