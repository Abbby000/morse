import { describe, expect, test } from "bun:test";
import { replayVerification } from "./replay.ts";
import { emptyLedger, type VerificationLedger } from "./types.ts";
import { recordClaim, recordEvidence, resolveClaims } from "./verify.ts";

function supportedLedger(): VerificationLedger {
  const withEvidence = recordEvidence(emptyLedger(), {
    id: "ev-tests",
    kind: "test",
    subject: "suite-green",
    summary: "bun test passed",
    at: 10,
    exitCode: 0,
  });
  return recordClaim(withEvidence, {
    id: "claim-green",
    type: "criterion",
    subject: "suite-green",
    evidenceIds: ["ev-tests"],
  });
}

function keys(ledger: VerificationLedger, recorded = resolveClaims(ledger)) {
  return replayVerification(ledger, recorded)
    .map((d) => `${d.kind}:${d.claimId}`)
    .sort();
}

describe("replayVerification", () => {
  test("identical replay reports no divergences", () => {
    const ledger = supportedLedger();

    expect(replayVerification(ledger, resolveClaims(ledger))).toEqual([]);
  });

  test("tampered evidence flips the resolution and the diff names the claim", () => {
    const ledger = supportedLedger();
    const recorded = resolveClaims(ledger);
    const tampered: VerificationLedger = {
      ...ledger,
      evidence: ledger.evidence.map((item) => ({ ...item, exitCode: 1 })),
    };

    expect(keys(tampered, recorded)).toEqual([
      "resolution-mismatch:claim-green",
    ]);
  });

  test("evidence referenced but missing from the ledger is a divergence", () => {
    const ledger = recordClaim(emptyLedger(), {
      id: "claim-ghost",
      type: "criterion",
      subject: "suite-green",
      evidenceIds: ["ev-gone"],
    });

    const divergences = replayVerification(ledger, resolveClaims(ledger));

    expect(keys(ledger)).toEqual(["missing-evidence:claim-ghost"]);
    expect(divergences[0]?.detail).toContain("ev-gone");
  });

  test("a recorded claim the ledger no longer has is unexpected", () => {
    const ledger = supportedLedger();
    const recorded = [
      ...resolveClaims(ledger),
      {
        id: "claim-extra",
        type: "criterion",
        subject: "suite-green",
        evidenceIds: ["ev-tests"],
        status: "supported" as const,
      },
    ];

    expect(keys(ledger, recorded)).toEqual(["unexpected-claim:claim-extra"]);
  });

  test("a claim missing from the record is a divergence", () => {
    const ledger = supportedLedger();

    expect(keys(ledger, [])).toEqual(["missing-claim:claim-green"]);
  });

  test("tampered claim inputs are caught even when the status matches", () => {
    const ledger = supportedLedger();
    const recorded = resolveClaims(ledger).map((claim) => ({
      ...claim,
      subject: "other-subject",
    }));

    expect(keys(ledger, recorded)).toContain("claim-mismatch:claim-green");
  });
});
