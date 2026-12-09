import { expect, test } from "bun:test";
import { isTransientError, MorseError, type ErrorKind } from "./errors";

const KINDS: readonly ErrorKind[] = [
  "auth",
  "network",
  "provider",
  "cancelled",
  "unavailable",
];

test("every error kind carries a code and both readable messages", () => {
  for (const kind of KINDS) {
    const error = new MorseError(kind, "raw detail");
    expect(error.code.length).toBeGreaterThan(0);
    expect(error.modelMessage).toBe("raw detail");
    expect(error.userMessage.length).toBeGreaterThan(0);
    expect(error.userMessage).not.toBe("raw detail");
    expect(error.message).toBe("raw detail");
  }
});

test("codes are stable per kind", () => {
  expect(new MorseError("auth", "x").code).toBe("AUTH");
  expect(new MorseError("network", "x").code).toBe("NETWORK");
  expect(new MorseError("provider", "x").code).toBe("PROVIDER");
  expect(new MorseError("cancelled", "x").code).toBe("CANCELLED");
  expect(new MorseError("unavailable", "x").code).toBe("UNAVAILABLE");
});

test("explicit code and messages win over the defaults", () => {
  const error = new MorseError("provider", "raw", 503, {
    code: "Overloaded",
    modelMessage: "the service is overloaded; retry later",
    userMessage: "The service is busy. Try again in a moment.",
  });
  expect(error.code).toBe("Overloaded");
  expect(error.modelMessage).toContain("overloaded");
  expect(error.userMessage).toContain("busy");
  expect(error.status).toBe(503);
});

test("retryable mirrors the transient check and can be overridden", () => {
  expect(new MorseError("network", "down").retryable).toBe(true);
  expect(new MorseError("provider", "failed (503)", 503).retryable).toBe(true);
  expect(new MorseError("provider", "bad request (400)").retryable).toBe(false);
  expect(new MorseError("auth", "expired").retryable).toBe(false);
  expect(
    new MorseError("provider", "raw", 503, { retryable: false }).retryable,
  ).toBe(false);
});

test("the old constructor shape still works, including transient checks", () => {
  const serverError = new MorseError("provider", "failed (503)", 503);
  expect(serverError.status).toBe(503);
  expect(isTransientError(serverError)).toBe(true);
  expect(isTransientError(new MorseError("network", "down"))).toBe(true);
  expect(
    isTransientError(new MorseError("provider", "bad request (400)")),
  ).toBe(false);
});
