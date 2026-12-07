import { expect, test } from "bun:test";
import {
  countLines,
  isGeneratedPath,
  parseNameStatus,
  parseNumstat,
} from "./changed-files";

test("parseNumstat reads counts, binaries, and renames", () => {
  const text = [
    "12\t3\tpackages/core/src/agent/agent.ts",
    "-\t-\tbun.lock",
    "4\t1\told/name.ts => new/name.ts",
    "",
  ].join("\n");
  const map = parseNumstat(text);
  expect(map.get("packages/core/src/agent/agent.ts")).toEqual({
    added: 12,
    deleted: 3,
  });
  expect(map.get("bun.lock")).toEqual({ added: 0, deleted: 0 });
  expect(map.get("new/name.ts")).toEqual({ added: 4, deleted: 1 });
});

test("parseNameStatus maps codes to statuses and keeps the new path", () => {
  const text = [
    "A\tpackages/core/src/new.ts",
    "M\tpackages/core/src/agent/agent.ts",
    "D\tpackages/core/src/old.ts",
    "R100\tpackages/core/src/a.ts\tpackages/core/src/b.ts",
  ].join("\n");
  const map = parseNameStatus(text);
  expect(map.get("packages/core/src/new.ts")).toBe("added");
  expect(map.get("packages/core/src/agent/agent.ts")).toBe("modified");
  expect(map.get("packages/core/src/old.ts")).toBe("deleted");
  expect(map.get("packages/core/src/b.ts")).toBe("renamed");
});

test("isGeneratedPath excludes generated docs, lockfile, and generated sources", () => {
  expect(isGeneratedPath("bun.lock")).toBe(true);
  expect(isGeneratedPath("docs/generated/generated-status.md")).toBe(true);
  expect(isGeneratedPath("packages/core/src/x.generated.ts")).toBe(true);
  expect(isGeneratedPath("packages/core/src/agent/agent.ts")).toBe(false);
  expect(isGeneratedPath("scripts/eslint-baseline.json")).toBe(false);
});

test("countLines handles trailing newlines and empty input", () => {
  expect(countLines(new TextEncoder().encode("a\nb\n"))).toBe(2);
  expect(countLines(new TextEncoder().encode("a\nb"))).toBe(2);
  expect(countLines(new Uint8Array(0))).toBe(0);
});
