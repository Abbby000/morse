import { describe, expect, test } from "bun:test";
import { emptyLedger } from "./types.ts";
import {
  completionStatus,
  recordClaim,
  recordEvidence,
  recordMutation,
  resolveClaims,
} from "./verify.ts";

const evidence = (id: string, at: number, exitCode?: number) => ({
  id,
  kind: "command" as const,
  subject: "tests",
  summary: `run ${id}`,
  at,
  ...(exitCode === undefined ? {} : { exitCode }),
});

const claim = (id: string, evidenceIds: readonly string[]) => ({
  id,
  type: "tests_pass",
  subject: "tests",
  evidenceIds,
});

describe("verification ledger", () => {
  test("supports a claim when matching evidence passed", () => {
    let ledger = emptyLedger();
    ledger = recordEvidence(ledger, evidence("e1", 10, 0));
    ledger = recordClaim(ledger, claim("c1", ["e1"]));
    expect(resolveClaims(ledger)).toEqual([
      { ...claim("c1", ["e1"]), status: "supported" },
    ]);
    expect(completionStatus(ledger)).toBe("verified");
  });

  test("refutes a claim when any cited check failed", () => {
    let ledger = emptyLedger();
    ledger = recordEvidence(ledger, evidence("e1", 10, 0));
    ledger = recordEvidence(ledger, evidence("e2", 11, 1));
    ledger = recordClaim(ledger, claim("c1", ["e1", "e2"]));
    expect(resolveClaims(ledger)[0]?.status).toBe("refuted");
    expect(completionStatus(ledger)).toBe("refuted");
  });

  test("marks evidence stale after a later mutation of the subject", () => {
    let ledger = emptyLedger();
    ledger = recordEvidence(ledger, evidence("e1", 10, 0));
    ledger = recordMutation(ledger, "tests", 20);
    ledger = recordClaim(ledger, claim("c1", ["e1"]));
    expect(resolveClaims(ledger)[0]?.status).toBe("stale");
    expect(completionStatus(ledger)).toBe("unverified");
  });

  test("leaves a claim unsupported when its evidence is absent or for another subject", () => {
    let ledger = emptyLedger();
    ledger = recordEvidence(ledger, {
      ...evidence("e1", 10, 0),
      subject: "lint",
    });
    ledger = recordClaim(ledger, claim("c1", ["missing", "e1"]));
    expect(resolveClaims(ledger)[0]?.status).toBe("unsupported");
    expect(completionStatus(ledger)).toBe("unverified");
  });

  test("a completion with no claims is unverified, and duplicates are ignored", () => {
    let ledger = emptyLedger();
    expect(completionStatus(ledger)).toBe("unverified");
    const e = evidence("e1", 10, 0);
    ledger = recordEvidence(recordEvidence(ledger, e), e);
    ledger = recordClaim(
      recordClaim(ledger, claim("c1", ["e1"])),
      claim("c1", ["e1"]),
    );
    expect(ledger.evidence).toHaveLength(1);
    expect(ledger.claims).toHaveLength(1);
  });
});
