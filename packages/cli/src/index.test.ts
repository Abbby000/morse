import { expect, test } from "bun:test";
import { createAgent, listModels } from "@morse/core";

test("resolves @morse/core through the workspace", () => {
  expect(typeof createAgent).toBe("function");
  expect(typeof listModels).toBe("function");
});
