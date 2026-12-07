import type { ResolvedClaim, VerificationLedger } from "./types.ts";
import { resolveClaims } from "./verify.ts";

/** An unsupported claim, listed by id and subject only. */
export type UnverifiedClaim = {
  readonly id: string;
  readonly subject: string;
};

export type VerificationReport = {
  readonly verified: readonly ResolvedClaim[];
  readonly refuted: readonly ResolvedClaim[];
  readonly stale: readonly ResolvedClaim[];
  readonly unverified: readonly UnverifiedClaim[];
};

/** Derive the report from ledger facts only, via claim resolution. */
export function buildReport(ledger: VerificationLedger): VerificationReport {
  const claims = resolveClaims(ledger);
  const byStatus = (status: ResolvedClaim["status"]): ResolvedClaim[] =>
    claims.filter((claim) => claim.status === status);
  return {
    verified: byStatus("supported"),
    refuted: byStatus("refuted"),
    stale: byStatus("stale"),
    unverified: byStatus("unsupported").map((claim) => ({
      id: claim.id,
      subject: claim.subject,
    })),
  };
}

function section(title: string, lines: readonly string[]): string {
  const body = lines.length > 0 ? lines : ["- none"];
  return [`${title}:`, ...body].join("\n");
}

export function formatReport(report: VerificationReport): string {
  const claimLine = (claim: ResolvedClaim): string =>
    `- ${claim.id} (${claim.subject})`;
  return [
    section("Verified claims", report.verified.map(claimLine)),
    section("Refuted claims", report.refuted.map(claimLine)),
    section("Stale claims", report.stale.map(claimLine)),
    section(
      "Unverified claims",
      report.unverified.map((claim) => `- ${claim.id} (${claim.subject})`),
    ),
  ].join("\n");
}
