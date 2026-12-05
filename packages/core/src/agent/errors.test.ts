import { expect, test } from "bun:test";
import { isTransientError, MorseError } from "./errors";

test("MorseError carries its kind and message", () => {
  const error = new MorseError("network", "Codex request failed");
  expect(error).toBeInstanceOf(Error);
  expect(error.name).toBe("MorseError");
  expect(error.kind).toBe("network");
  expect(error.message).toBe("Codex request failed");
});

test("a typed HTTP status decides retry without parsing the message", () => {
  expect(isTransientError(new MorseError("provider", "failed", 503))).toBe(
    true,
  );
  expect(isTransientError(new MorseError("provider", "failed", 429))).toBe(
    true,
  );
  expect(isTransientError(new MorseError("provider", "failed", 400))).toBe(
    false,
  );
  expect(isTransientError(new MorseError("auth", "failed", 500))).toBe(false);
  expect(isTransientError(new MorseError("network", "drop"))).toBe(true);
});

test("a legacy message without a status still parses", () => {
  expect(isTransientError(new MorseError("provider", "failed (502)"))).toBe(
    true,
  );
});

test("MorseError kinds cover the error model", () => {
  expect(new MorseError("auth", "no login").kind).toBe("auth");
  expect(
    new MorseError("provider", "Codex reported a failed response").kind,
  ).toBe("provider");
  expect(new MorseError("cancelled", "run aborted").kind).toBe("cancelled");
});
