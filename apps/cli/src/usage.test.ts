import { expect, test } from "bun:test";
import { parseArgs } from "./args";
import { usageText } from "./usage";
import { versionText } from "./version";
import { helpFor, helpText } from "./tui/command-help";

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

test("--version and -v are parsed before task words", () => {
  expect(parseArgs(["--version"]).showVersion).toBe(true);
  expect(parseArgs(["-v", "fix", "it"]).showVersion).toBe(true);
  expect(parseArgs(["-V"]).showVersion).toBe(true);
  expect(parseArgs(["fix it"]).showVersion).toBe(false);
  expect(versionText()).toBe("morse 0.0.0");
});

test("targeted help shows one command with its options", () => {
  expect(helpFor("status")).toContain("/status [subcommand]");
  expect(helpFor("status")).toContain("usage");
  expect(helpFor("/theme")).toContain("auto");
  expect(helpFor("missing")).toBeNull();
  expect(helpText("missing")).toContain("no help for missing");
  expect(helpText()).toContain("/connect");
});

test("usage lists every supported flag and the interactive commands", () => {
  const text = usageText();
  for (const flag of [
    "--model",
    "-m",
    "--think",
    "-t",
    "--cwd",
    "--max-turns",
    "--models",
    "--reasoning",
    "--record",
    "--replay",
    "--yes",
    "--watch",
    "--classic",
    "-c",
    "--theme",
    "--session",
    "-s",
    "--doctor",
    "--no-alt-screen",
    "--help",
    "--version",
    "-V",
    "-o",
    "-p",
    "-d",
    "-r",
    "-a",
    "--no-watch",
    "--prompt-file",
    "--dry-run",
    "--list-tools",
    "--print-model",
    "--quiet",
    "--output-format",
  ]) {
    expect(text).toContain(flag);
  }
  expect(text).toContain("/help");
  expect(text).toContain("morse [flags] [task]");
});
