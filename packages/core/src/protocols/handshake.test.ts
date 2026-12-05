import { describe, expect, test } from "bun:test";
import { negotiate } from "./handshake";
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
