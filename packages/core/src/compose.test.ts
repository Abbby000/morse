import { expect, test } from "bun:test";
import { composeRuntime, toolGrants } from "./compose";

test("toolGrants creates one grant per known tool", () => {
  const grants = toolGrants(["read", "bash", "unknown-tool"]);
  expect(grants).toHaveLength(2);
  expect(grants.map((grant) => grant.capability.description)).toEqual([
    "run read",
    "run bash",
  ]);
});

test("composeRuntime registers grants and keeps the given policy", () => {
  const grants = toolGrants(["read"]);
  const id = grants[0]?.capability.id;
  if (id === undefined) throw new Error("no read grant");
  const policy = {
    allowedRoots: [],
    allowNetwork: false,
    maxCommandMs: 1000,
    maxOutputBytes: 100,
  };
  const composed = composeRuntime(grants, policy);
  expect(composed.capabilities.allows(id)).toBe(true);
  expect(composed.sandbox).toBe(policy);
});
