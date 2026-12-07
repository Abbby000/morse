import type { ResolvedClaim, VerificationLedger } from "./types.ts";
import { resolveClaims } from "./verify.ts";

/** One way a replayed ledger disagrees with the recorded resolutions. */
export type ReplayDivergence = {
  readonly claimId: string;
  readonly kind:
    | "resolution-mismatch"
    | "claim-mismatch"
    | "missing-evidence"
    | "missing-claim"
    | "unexpected-claim";
  readonly detail: string;
};

function sameIds(
  left: readonly string[],
  right: readonly string[],
): boolean {
  return (
    left.length === right.length &&
    left.every((id, index) => id === right[index])
  );
}

/**
 * Re-derives claim resolutions from `ledger` and diffs them against the
 * resolutions recorded during the run.
 *
 * Identical replay returns an empty list. Divergence anywhere — a
 * claim resolving differently, tampered claim inputs, evidence the
 * claim references but the ledger no longer holds, or a claim present
 * on only one side — is reported per claim instead of passing quietly.
 */
export function replayVerification(
  ledger: VerificationLedger,
  recorded: readonly ResolvedClaim[],
): readonly ReplayDivergence[] {
  const divergences: ReplayDivergence[] = [];
  const rederived = resolveClaims(ledger);
  const recordedById = new Map(recorded.map((claim) => [claim.id, claim]));

  for (const claim of rederived) {
    for (const evidenceId of claim.evidenceIds) {
      if (!ledger.evidence.some((item) => item.id === evidenceId)) {
        divergences.push({
          claimId: claim.id,
          kind: "missing-evidence",
          detail: `claim "${claim.id}" references missing evidence "${evidenceId}"`,
        });
      }
    }
    const seen = recordedById.get(claim.id);
    if (seen === undefined) {
      divergences.push({
        claimId: claim.id,
        kind: "missing-claim",
        detail: `claim "${claim.id}" is missing from the record`,
      });
      continue;
    }
    if (
      seen.type !== claim.type ||
      seen.subject !== claim.subject ||
      !sameIds(seen.evidenceIds, claim.evidenceIds)
    ) {
      divergences.push({
        claimId: claim.id,
        kind: "claim-mismatch",
        detail: `recorded claim "${claim.id}" differs from the ledger claim`,
      });
    }
    if (seen.status !== claim.status) {
      divergences.push({
        claimId: claim.id,
        kind: "resolution-mismatch",
        detail: `claim "${claim.id}" recorded as ${seen.status} but replays as ${claim.status}`,
      });
    }
  }

  const rederivedIds = new Set(rederived.map((claim) => claim.id));
  for (const claim of recorded) {
    if (!rederivedIds.has(claim.id)) {
      divergences.push({
        claimId: claim.id,
        kind: "unexpected-claim",
        detail: `recorded claim "${claim.id}" has no ledger claim`,
      });
    }
  }

  return divergences;
}
