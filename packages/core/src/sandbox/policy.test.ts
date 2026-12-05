import { expect, test } from "bun:test";
import { checkLimits, checkNetwork, checkPath, OPEN_POLICY } from "./";

const policy = {
  ...OPEN_POLICY,
  allowedRoots: ["C:/work/repo"],
  allowNetwork: false,
  maxCommandMs: 1000,
  maxOutputBytes: 1024,
};

test("the open policy accepts a path without a root list", () => {
  expect(checkPath(OPEN_POLICY, "C:/work/repo", "../secret").allowed).toBe(
    true,
  );
});

test("a restricted policy accepts paths inside an allowed root", () => {
  expect(
    checkPath(policy, "C:/work/repo", "apps/cli/src/main.ts").allowed,
  ).toBe(true);
});

test("a restricted policy rejects paths outside an allowed root", () => {
  const result = checkPath(policy, "C:/work/repo", "../secret");
  expect(result.allowed).toBe(false);
  expect(result.reason).toContain("outside sandbox");
});

test("network and limit checks report their own reason", () => {
  expect(checkNetwork(policy).reason).toContain("network access");
  expect(checkLimits({ ...policy, maxCommandMs: -1 }).reason).toContain(
    "limits",
  );
});
