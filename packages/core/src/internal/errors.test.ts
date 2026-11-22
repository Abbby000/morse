import { expect, test } from "bun:test";
import { MorseError } from "./errors";

test("MorseError carries its kind and message", () => {
  const error = new MorseError("network", "Codex request failed");
  expect(error).toBeInstanceOf(Error);
  expect(error.name).toBe("MorseError");
  expect(error.kind).toBe("network");
  expect(error.message).toBe("Codex request failed");
});

test("MorseError kinds cover the error model", () => {
  expect(new MorseError("auth", "no login").kind).toBe("auth");
  expect(
    new MorseError("provider", "Codex reported a failed response").kind,
  ).toBe("provider");
  expect(new MorseError("cancelled", "run aborted").kind).toBe("cancelled");
});
