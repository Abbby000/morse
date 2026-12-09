import { describe, expect, test } from "bun:test";
import { negotiate, semverSatisfies } from "./handshake";
import type { SessionProfile } from "./session";

const profile = (protocolVersion: string): SessionProfile => ({
  protocolVersion,
  approve: "sync",
  policyCeiling: "apply",
});

describe("version handshake", () => {
  test("accepts the current protocol version", () => {
    expect(negotiate(profile("1.0.0")).accepted).toBe(true);
  });

  test("accepts a compatible minor version in the same major", () => {
    expect(negotiate(profile("1.4.0")).accepted).toBe(true);
  });

  test("accepts versions up to the caret upper bound", () => {
    expect(negotiate(profile("1.9.9")).accepted).toBe(true);
  });

  test("refuses a version below the current major", () => {
    expect(negotiate(profile("0.9.9")).accepted).toBe(false);
  });

  test("refuses a prerelease of the current major", () => {
    expect(negotiate(profile("1.4.0-alpha")).accepted).toBe(false);
  });

  test("refuses a different major version with a structured error", () => {
    const result = negotiate(profile("2.0.0"));
    expect(result.accepted).toBe(false);
    if (!result.accepted) {
      expect(result.code).toBe(-32001);
      expect(result.message).toContain("protocol");
    }
  });

  test("refuses a malformed version", () => {
    const result = negotiate(profile("not-a-version"));
    expect(result.accepted).toBe(false);
  });

  test("refuses an unknown approve mode", () => {
    const bad = {
      ...profile("1.0.0"),
      approve: "unknown",
    } as unknown as SessionProfile;
    expect(negotiate(bad).accepted).toBe(false);
  });
});

describe("semverSatisfies range syntax", () => {
  const cases: readonly (readonly [string, string, boolean])[] = [
    ["1.2.3", "1.2.3", true],
    ["1.2.4", "1.2.3", false],
    ["1.2.3", "=1.2.3", true],
    ["1.2.3", "=1.2.4", false],
    ["1.2.3", "^1.2.3", true],
    ["1.9.9", "^1.2.3", true],
    ["2.0.0", "^1.2.3", false],
    ["1.2.2", "^1.2.3", false],
    ["0.2.9", "^0.2.3", true],
    ["0.3.0", "^0.2.3", false],
    ["0.0.3", "^0.0.3", true],
    ["0.0.4", "^0.0.3", false],
    ["0.9.9", "^0.x", true],
    ["1.0.0", "^0.x", false],
    ["1.2.3", "~1.2.3", true],
    ["1.2.9", "~1.2.3", true],
    ["1.3.0", "~1.2.3", false],
    ["1.2.2", "~1.2.3", false],
    ["1.2.3", ">=1.2.3", true],
    ["1.2.2", ">=1.2.3", false],
    ["1.2.4", ">1.2.3", true],
    ["1.2.3", ">1.2.3", false],
    ["1.2.3", "<=1.2.3", true],
    ["1.2.4", "<=1.2.3", false],
    ["1.2.2", "<1.2.3", true],
    ["1.2.3", "<1.2.3", false],
    ["9.9.9", "*", true],
    ["not-a-version", "*", false],
    ["9.9.9", "x", true],
    ["1.9.9", "1.x", true],
    ["2.0.0", "1.x", false],
    ["1.2.9", "1.2.x", true],
    ["1.3.0", "1.2.x", false],
    ["1.5.0", ">=1.2.3 <2.0.0", true],
    ["2.0.0", ">=1.2.3 <2.0.0", false],
    ["1.2.2", ">=1.2.3 <2.0.0", false],
    ["1.4.0-alpha", ">=1.0.0 <2.0.0", false],
    ["1.2.3-alpha", "1.2.3-alpha", true],
    ["1.2.3", ">=bogus", false],
  ];

  test("each range syntax accepts and refuses as listed", () => {
    for (const [version, range, expected] of cases) {
      expect(semverSatisfies(version, range)).toBe(expected);
    }
  });
});
