/**
 * Boundary validation for JSON-RPC 2.0 envelopes and session events.
 * Implements the subset of JSON Schema needed by the protocol: object type,
 * required properties and property types. No new dependency.
 * Error codes follow https://www.jsonrpc.org/specification section 5.1.
 */
import { isSessionEvent, isSessionMethod } from "./session";

export type ValidationOk = { readonly ok: true };
export type ValidationError = {
  readonly ok: false;
  readonly code: number;
  readonly message: string;
};
export type ValidationResult = ValidationOk | ValidationError;

const reject = (code: number, message: string): ValidationError => ({
  ok: false,
  code,
  message,
});

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

export function validateEnvelope(value: unknown): ValidationResult {
  if (!isObject(value)) return reject(-32600, "Invalid Request");
  if (value["jsonrpc"] !== "2.0") return reject(-32600, "Invalid Request");
  const method = value["method"];
  if (typeof method !== "string" || !isSessionMethod(method))
    return reject(-32600, "Invalid Request");
  if ("params" in value && !isObject(value["params"]))
    return reject(-32602, "Invalid params");
  if (
    "id" in value &&
    typeof value["id"] !== "string" &&
    typeof value["id"] !== "number" &&
    value["id"] !== null
  )
    return reject(-32600, "Invalid Request");
  return { ok: true };
}

export function validateEvent(value: unknown): ValidationResult {
  if (!isSessionEvent(value)) return reject(-32600, "Invalid Request");
  return { ok: true };
}
