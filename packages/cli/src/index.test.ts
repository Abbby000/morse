import { expect, test } from "bun:test";
import { name } from "@morse/core";

test("resolves @morse/core through the workspace", () => {
  expect(name).toBe("@morse/core");
});
