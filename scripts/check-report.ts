import { readFileSync } from "node:fs";
import {
  buildReport,
  formatReport,
} from "../packages/core/src/verify/report.ts";
import {
  emptyLedger,
  type VerificationLedger,
} from "../packages/core/src/verify/types.ts";

export function parseLedger(text: string): VerificationLedger {
  const parsed: unknown = JSON.parse(text);
  if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("ledger file must contain a JSON object");
  }
  const record = parsed as Record<string, unknown>; // typed-ok: parsed passed the object guard above
  return {
    evidence: Array.isArray(record["evidence"])
      ? (record["evidence"] as VerificationLedger["evidence"]) // typed-ok: entries pass to buildReport uninterpreted
      : [],
    mutations:
      record["mutations"] !== null &&
      typeof record["mutations"] === "object" &&
      !Array.isArray(record["mutations"])
        ? (record["mutations"] as VerificationLedger["mutations"]) // typed-ok: mutations passed the object guard above
        : {},
    claims: Array.isArray(record["claims"])
      ? (record["claims"] as VerificationLedger["claims"]) // typed-ok: entries pass to buildReport uninterpreted
      : [],
  };
}

if (import.meta.main) {
  const path = process.argv.slice(2).find((arg) => !arg.startsWith("--"));
  const ledger = path ? parseLedger(readFileSync(path, "utf8")) : emptyLedger();
  console.log(formatReport(buildReport(ledger)));
}
