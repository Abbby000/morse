import { expect, test } from "bun:test";
import type { ToolCallState } from "../types";
import { toolDetails, toolHeading } from "./tool-call-model";

function call(name: string, args: Record<string, unknown>): ToolCallState {
  return {
    id: "c1",
    info: { name, args },
    summary: "",
    phase: "done",
    startedAt: 0,
    finishedAt: 1,
    result: { ok: true, output: "1\n2\n3\n4\n5\n6" },
  };
}

test("a bash heading names the command", () => {
  expect(toolHeading(call("bash", { command: "git status" }))).toEqual({
    text: "ran git status",
    muted: false,
  });
});

test("a read heading is muted and names the path", () => {
  expect(toolHeading(call("read", { path: "a.ts" }))).toEqual({
    text: "read a.ts",
    muted: true,
  });
});

test("a write heading names the first file", () => {
  expect(
    toolHeading(call("write", { files: [{ path: "docs.md", content: "x" }] })),
  ).toEqual({ text: "write docs.md", muted: false });
});

test("detail limits match the tool", () => {
  expect(toolDetails(call("bash", { command: "x" }))).toHaveLength(3);
  expect(toolDetails(call("search", { pattern: "x" }))).toHaveLength(2);
  expect(
    toolDetails(
      call("write", {
        files: [{ path: "a", content: "1\n2\n3\n4\n5\n6" }],
      }),
    ),
  ).toHaveLength(5);
  expect(toolDetails(call("read", { path: "a" }))).toHaveLength(0);
});
