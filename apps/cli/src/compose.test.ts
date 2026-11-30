import { expect, test } from "bun:test";
import { capabilityId, type CapabilityGrant } from "@morse/core";
import { composeCli } from "./compose";

test("the CLI composition registers its own grants", () => {
  const id = capabilityId("shell.exec");
  if (id === null) throw new Error("bad test id");
  const grants: CapabilityGrant[] = [
    {
      capability: { id, scope: "shell", description: "run a command" },
      allowed: true,
    },
  ];
  const composed = composeCli(grants);
  expect(composed.capabilities.allows(id)).toBe(true);
  expect(composed.kernel.snapshot().phase).toBe("idle");
});
