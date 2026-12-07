import { expect, test } from "bun:test";
import { hookRunsLefthook } from "./check-hooks";

test("a lefthook-generated hook is recognized", () => {
  const text = [
    "#!/bin/sh",
    "exec lefthook run pre-commit \"$@\"",
  ].join("\n");
  expect(hookRunsLefthook(text)).toBe(true);
});

test("an unrelated hook is not recognized", () => {
  expect(hookRunsLefthook("#!/bin/sh\necho hi\n")).toBe(false);
});
