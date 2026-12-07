/**
 * Async tool calling types. A call returns a handle immediately and
 * completes later as events. See
 * docs/canonical/architecture/01-execution-core/08-async-steer-tool-calling.md.
 * Types and validation only. No scheduler and no runtime behavior here.
 */
import type { ValidationResult } from "./schema";

/** Events mirror session protocol naming. */
export const ASYNC_TOOL_EVENT_KINDS = [
  "tool.queued",
  "tool.started",
  "tool.completed",
  "tool.failed",
  "tool.cancelled",
] as const;

export type AsyncToolEventKind = (typeof ASYNC_TOOL_EVENT_KINDS)[number];

/** Scheduling input declared per tool. Never a policy bypass. */
export const CONCURRENCY_CLASSES = [
  "read-only",
  "disjoint-write",
  "serial",
] as const;

export type ConcurrencyClass = (typeof CONCURRENCY_CLASSES)[number];

/**
 * One async tool call. Retrying a dispatch with the same idempotency
 * key returns the same handle instead of running the tool twice.
 */
export type AsyncToolRequest = {
  readonly id: string;
  readonly idempotencyKey: string;
  readonly toolName: string;
  readonly args: Readonly<Record<string, unknown>>;
  readonly concurrencyClass: ConcurrencyClass;
  readonly timeoutMs: number;
  readonly priority?: number;
};

/** Event for one async tool call. `data` carries the result, the typed error, or partial output. */
export type AsyncToolEvent = {
  readonly kind: AsyncToolEventKind;
  readonly id: string;
  readonly idempotencyKey: string;
  readonly ts: string;
  readonly data?: Readonly<Record<string, unknown>>;
};

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const reject = (message: string): ValidationResult => ({
  ok: false,
  code: -32602,
  message,
});

function nonEmptyField(
  value: Record<string, unknown>,
  key: string,
): ValidationResult | null {
  const field = value[key];
  if (typeof field === "string" && field !== "") return null;
  return reject(`${key} must be a non-empty string`);
}

function isPositiveFinite(value: unknown): value is number {
  return (
    typeof value === "number" && Number.isFinite(value) && value > 0
  );
}

/** Boundary validation. Returns a typed result and never throws. */
export function validateAsyncToolRequest(value: unknown): ValidationResult {
  if (!isObject(value)) return reject("Invalid params");
  for (const key of ["id", "idempotencyKey", "toolName"]) {
    const failure = nonEmptyField(value, key);
    if (failure !== null) return failure;
  }
  if (!isObject(value["args"])) return reject("args must be an object");
  if (
    typeof value["concurrencyClass"] !== "string" ||
    !CONCURRENCY_CLASSES.some((kind) => kind === value["concurrencyClass"])
  )
    return reject("concurrencyClass is unknown");
  if (!isPositiveFinite(value["timeoutMs"])) {
    return reject("timeoutMs must be a positive number");
  }
  if ("priority" in value) {
    const priority = value["priority"];
    if (typeof priority !== "number" || !Number.isFinite(priority)) {
      return reject("priority must be a number");
    }
  }
  return { ok: true };
}
