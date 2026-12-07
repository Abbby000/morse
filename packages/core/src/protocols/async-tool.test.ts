import { describe, expect, test } from "bun:test";
import {
  ASYNC_TOOL_EVENT_KINDS,
  validateAsyncToolRequest,
} from "./async-tool";

const valid = {
  id: "call-1",
  idempotencyKey: "key-1",
  toolName: "read",
  args: { path: "src/main.ts" },
  concurrencyClass: "read-only",
  timeoutMs: 1_000,
};

describe("Async tool calling types", () => {
  test("the five event kinds from the spec are present", () => {
    expect(ASYNC_TOOL_EVENT_KINDS).toEqual([
      "tool.queued",
      "tool.started",
      "tool.completed",
      "tool.failed",
      "tool.cancelled",
    ]);
  });

  test("accepts a well-formed request", () => {
    expect(validateAsyncToolRequest(valid).ok).toBe(true);
  });

  test("rejects an empty id", () => {
    expect(validateAsyncToolRequest({ ...valid, id: "" }).ok).toBe(false);
  });

  test("rejects an empty idempotency key", () => {
    expect(
      validateAsyncToolRequest({ ...valid, idempotencyKey: "" }).ok,
    ).toBe(false);
  });

  test("rejects an empty tool name", () => {
    expect(validateAsyncToolRequest({ ...valid, toolName: "" }).ok).toBe(
      false,
    );
  });

  test("rejects an unknown concurrency class", () => {
    expect(
      validateAsyncToolRequest({ ...valid, concurrencyClass: "parallel" }).ok,
    ).toBe(false);
  });

  test("rejects a non-positive timeout", () => {
    expect(validateAsyncToolRequest({ ...valid, timeoutMs: 0 }).ok).toBe(
      false,
    );
    expect(validateAsyncToolRequest({ ...valid, timeoutMs: -1 }).ok).toBe(
      false,
    );
  });
});
