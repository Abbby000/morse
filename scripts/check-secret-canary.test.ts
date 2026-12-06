import { expect, test } from "bun:test";
import { scanForSecretCanary } from "./check-secret-canary";

// Clearly fake test value; not a real secret.
const CANARY = "fake-canary-secret-for-test-only";

test("canary present in a block fails and names the block", () => {
  const hits = scanForSecretCanary(CANARY, [
    { name: "model-context/sample", text: "hello, no secret here" },
    { name: "log/sample", text: `INFO leaking ${CANARY} now` },
    { name: "ledger/sample", text: "entry 1: session started" },
  ]);
  expect(hits).toEqual([{ block: "log/sample" }]);
});

test("canary absent from all blocks passes", () => {
  const hits = scanForSecretCanary(CANARY, [
    { name: "model-context/sample", text: "hello, no secret here" },
    { name: "log/sample", text: "INFO run started" },
    { name: "ledger/sample", text: "entry 1: session started" },
  ]);
  expect(hits).toEqual([]);
});

test("empty canary is an error, not a pass", () => {
  expect(() =>
    scanForSecretCanary("", [{ name: "log/sample", text: "anything" }]),
  ).toThrow("canary secret must not be empty");
  expect(() =>
    scanForSecretCanary("   ", [{ name: "log/sample", text: "anything" }]),
  ).toThrow("canary secret must not be empty");
});
