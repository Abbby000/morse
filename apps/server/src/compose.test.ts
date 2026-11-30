import { expect, test } from "bun:test";
import { capabilityId, type CapabilityGrant } from "@morse/core";
import { composeServer } from "./compose";

test("the server composition keeps network disabled unless granted", () => {
  const id = capabilityId("network.fetch");
  if (id === null) throw new Error("bad test id");
  const grants: CapabilityGrant[] = [
    {
      capability: { id, scope: "network", description: "fetch a URL" },
      allowed: false,
    },
  ];
  const composed = composeServer(grants);
  expect(composed.capabilities.allows(id)).toBe(false);
  expect(composed.kernel.snapshot().phase).toBe("idle");
});
