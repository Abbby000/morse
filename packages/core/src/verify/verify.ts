import { TRUST_LABELS, type TrustLabel } from "../ontology/types";
import type {
  ClaimInput,
  ClaimStatus,
  Evidence,
  ResolvedClaim,
  VerificationLedger,
} from "./types.ts";

export function recordEvidence(
  ledger: VerificationLedger,
  evidence: Evidence,
): VerificationLedger {
  if (ledger.evidence.some((item) => item.id === evidence.id)) return ledger;
  return { ...ledger, evidence: [...ledger.evidence, evidence] };
}

/** Record a mutation so evidence collected before it becomes stale. */
export function recordMutation(
  ledger: VerificationLedger,
  subject: string,
  at: number,
): VerificationLedger {
  return {
    ...ledger,
    mutations: { ...ledger.mutations, [subject]: at },
  };
}

export function recordClaim(
  ledger: VerificationLedger,
  claim: ClaimInput,
): VerificationLedger {
  if (ledger.claims.some((item) => item.id === claim.id)) return ledger;
  return { ...ledger, claims: [...ledger.claims, claim] };
}

/** The weakest trust among the claim's source and the evidence it cites. */
function trustOf(
  claim: ClaimInput,
  evidence: readonly Evidence[],
): TrustLabel | undefined {
  const labels: TrustLabel[] = [
    ...(claim.provenance === undefined ? [] : [claim.provenance.trust]),
    ...evidence.flatMap((item) =>
      item.provenance === undefined ? [] : [item.provenance.trust],
    ),
  ];
  return labels.reduce<TrustLabel | undefined>(
    (weakest, label) =>
      weakest === undefined ||
      TRUST_LABELS.indexOf(label) > TRUST_LABELS.indexOf(weakest)
        ? label
        : weakest,
    undefined,
  );
}

function resolved(
  claim: ClaimInput,
  evidence: readonly Evidence[],
  status: ClaimStatus,
): ResolvedClaim {
  const trust = trustOf(claim, evidence);
  return { ...claim, status, ...(trust === undefined ? {} : { trust }) };
}

export function resolveClaims(
  ledger: VerificationLedger,
): readonly ResolvedClaim[] {
  return ledger.claims.map((claim) => {
    const evidence = claim.evidenceIds
      .map((id) => ledger.evidence.find((item) => item.id === id))
      .filter((item): item is Evidence => item !== undefined);

    const failed = evidence.find((item) => (item.exitCode ?? 0) !== 0);
    if (failed !== undefined) return resolved(claim, evidence, "refuted");

    const relevant = evidence.filter((item) => item.subject === claim.subject);
    if (relevant.length === 0) return resolved(claim, evidence, "unsupported");

    const changedAt = ledger.mutations[claim.subject];
    if (
      changedAt !== undefined &&
      relevant.every((item) => item.at < changedAt)
    ) {
      return resolved(claim, evidence, "stale");
    }
    return resolved(claim, evidence, "supported");
  });
}

/** A completion is honest only when every claim it makes is supported. */
export function completionStatus(
  ledger: VerificationLedger,
): "verified" | "refuted" | "unverified" {
  const claims = resolveClaims(ledger);
  if (claims.some((claim) => claim.status === "refuted")) return "refuted";
  if (claims.length === 0) return "unverified";
  return claims.every((claim) => claim.status === "supported")
    ? "verified"
    : "unverified";
}
