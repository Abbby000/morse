import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "bun:test";
import {
  isSessionMethod,
  validateEnvelope,
} from "../packages/core/src/protocols";

const fixture = join(import.meta.dir, "fixtures", "session-v1.jsonl");
const lines = readFileSync(fixture, "utf8")
  .split("\n")
  .filter((line) => line.trim() !== "");

describe("golden session transcript v1", () => {
  test("every line is a valid protocol envelope", () => {
    for (const line of lines) {
      const parsed: unknown = JSON.parse(line);
      expect(validateEnvelope(parsed).ok).toBe(true);
    }
  });

  test("the command sequence is pinned", () => {
    const methods = lines.map((line) => {
      const parsed = JSON.parse(line) as { method: string };
      return parsed.method;
    });
    expect(methods).toEqual([
      "session.create",
      "turn.submit",
      "approval.respond",
      "ledger.get",
    ]);
    for (const method of methods) expect(isSessionMethod(method)).toBe(true);
  });

  test("a renamed method would fail the golden test", () => {
    const parsed: unknown = JSON.parse(lines[0] ?? "{}");
    expect(validateEnvelope(parsed).ok).toBe(true);
    if (typeof parsed === "object" && parsed !== null)
      expect(
        validateEnvelope({ ...parsed, method: "session.renamed" }).ok,
      ).toBe(false);
  });
});
