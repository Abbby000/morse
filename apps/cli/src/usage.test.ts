import { expect, test } from "bun:test";
import { parseArgs } from "./args";
import { usageText } from "./usage";

test("--help and -h are parsed before any task words", () => {
  expect(parseArgs(["--help"]).help).toBe(true);
  expect(parseArgs(["-h", "fix", "the", "bug"]).help).toBe(true);
  expect(parseArgs(["fix the bug"]).help).toBe(false);
});

test("unknown long flags are reported and never become task words", () => {
  const options = parseArgs(["--modl", "luna", "fix", "it"]);
  expect(options.unknownFlags).toEqual(["--modl"]);
  expect(options.task).toBe("luna fix it");

  const afterSeparator = parseArgs(["--", "--literal", "task"]);
  expect(afterSeparator.unknownFlags).toEqual([]);
  expect(afterSeparator.task).toBe("--literal task");
});

test("usage lists every supported flag and the interactive commands", () => {
  const text = usageText();
  for (const flag of [
    "--model",
    "--think",
    "--models",
    "--reasoning",
    "--record",
    "--replay",
    "--yes",
    "--watch",
    "--classic",
    "--theme",
    "--session",
    "--doctor",
    "--no-alt-screen",
    "--help",
  ]) {
    expect(text).toContain(flag);
  }
  expect(text).toContain("/help");
  expect(text).toContain("morse [flags] [task]");
});
