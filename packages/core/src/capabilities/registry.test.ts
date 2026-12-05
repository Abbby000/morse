import { expect, test } from "bun:test";
import { capabilityId, createCapabilityRegistry, type CapabilityId } from "./";

function capability(
  raw: string,
  scope: "fs" | "shell" | "network" | "model" | "skill",
) {
  const id = capabilityId(raw);
  if (id === null) throw new Error(`bad test id ${raw}`);
  return { id, scope, description: raw };
}

test("a grant is allowed only when explicitly enabled", () => {
  const registry = createCapabilityRegistry([
    { capability: capability("fs.read", "fs"), allowed: true },
    { capability: capability("shell.exec", "shell"), allowed: false },
  ]);
  expect(registry.allows("fs.read")).toBe(true);
  expect(registry.allows("shell.exec")).toBe(false);
  expect(registry.allows("network.fetch")).toBe(false);
});

test("duplicate capability ids are rejected", () => {
  const registry = createCapabilityRegistry([
    { capability: capability("fs.read", "fs"), allowed: true },
  ]);
  expect(() =>
    registry.register({
      capability: capability("fs.read", "fs"),
      allowed: false,
    }),
  ).toThrow("duplicate capability id");
});

test("invalid ids are rejected at registration", () => {
  expect(() =>
    createCapabilityRegistry([
      {
        capability: {
          id: "Bad Id" as CapabilityId,
          scope: "fs",
          description: "bad",
        },
        allowed: true,
      },
    ]),
  ).toThrow("invalid capability id");
});
