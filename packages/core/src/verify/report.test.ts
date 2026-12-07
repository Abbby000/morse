import { describe, expect, test } from "bun:test";
import { buildReport, formatReport } from "./report.ts";
import {
  buildReport as publicBuildReport,
  formatReport as publicFormatReport,
  type UnverifiedClaim,
  type VerificationReport,
} from "./index.ts";
import { emptyLedger } from "./types.ts";
import { recordClaim, recordEvidence, recordMutation } from "./verify.ts";

const evidence = (
  id: string,
  at: number,
  subject = "tests",
  exitCode?: number,
) => ({
  id,
  kind: "command" as const,
  subject,
  summary: `run ${id}`,
  at,
  ...(exitCode === undefined ? {} : { exitCode }),
});

const claim = (
  id: string,
  subject: string,
  evidenceIds: readonly string[],
) => ({
  id,
  type: "tests_pass",
  subject,
  evidenceIds,
});

function unverifiedSection(text: string): string {
  const index = text.indexOf("Unverified claims:");
  return index === -1 ? "" : text.slice(index);
}

describe("ledger-derived report", () => {
  test("an unsupported claim lands in the unverified section by id and subject", () => {
    let ledger = emptyLedger();
    ledger = recordEvidence(ledger, evidence("e1", 10, "lint", 0));
    ledger = recordClaim(ledger, claim("c-missing", "tests", ["absent"]));
    ledger = recordClaim(ledger, claim("c-irrelevant", "tests", ["e1"]));

    const report = buildReport(ledger);
    expect(report.unverified).toEqual([
      { id: "c-missing", subject: "tests" },
      { id: "c-irrelevant", subject: "tests" },
    ]);
    const text = formatReport(report);
    expect(text).toContain("Unverified claims:");
    expect(unverifiedSection(text)).toContain("- c-missing (tests)");
    expect(unverifiedSection(text)).toContain("- c-irrelevant (tests)");
  });

  test("a supported claim is verified and absent from the unverified section", () => {
    let ledger = emptyLedger();
    ledger = recordEvidence(ledger, evidence("e1", 10, "tests", 0));
    ledger = recordClaim(ledger, claim("c-ok", "tests", ["e1"]));

    const report = buildReport(ledger);
    expect(report.verified.map((item) => item.id)).toEqual(["c-ok"]);
    expect(report.unverified).toEqual([]);
    const text = formatReport(report);
    expect(text).toContain("c-ok");
    expect(unverifiedSection(text)).not.toContain("c-ok");
    expect(unverifiedSection(text)).toContain("- none");
  });

  test("a refuted claim is reported separately from unverified claims", () => {
    let ledger = emptyLedger();
    ledger = recordEvidence(ledger, evidence("e1", 10, "tests", 1));
    ledger = recordClaim(ledger, claim("c-bad", "tests", ["e1"]));

    const report = buildReport(ledger);
    expect(report.refuted.map((item) => item.id)).toEqual(["c-bad"]);
    expect(report.verified).toEqual([]);
    expect(report.unverified).toEqual([]);
    expect(formatReport(report)).toContain("Refuted claims:\n- c-bad (tests)");
  });

  test("a stale claim is reported separately from unverified claims", () => {
    let ledger = emptyLedger();
    ledger = recordEvidence(ledger, evidence("e1", 10, "tests", 0));
    ledger = recordMutation(ledger, "tests", 20);
    ledger = recordClaim(ledger, claim("c-stale", "tests", ["e1"]));

    const report = buildReport(ledger);
    expect(report.stale.map((item) => item.id)).toEqual(["c-stale"]);
    expect(report.unverified).toEqual([]);
    expect(formatReport(report)).toContain("Stale claims:\n- c-stale (tests)");
  });

  test("the public index exports the report builders", () => {
    const report: VerificationReport = publicBuildReport(emptyLedger());
    const unverified: readonly UnverifiedClaim[] = report.unverified;
    expect(unverified).toEqual([]);
    expect(publicFormatReport(report)).toContain("Verified claims:");
  });

  test("an empty ledger formats every section as none", () => {
    const text = formatReport(buildReport(emptyLedger()));
    expect(text).toBe(
      [
        "Verified claims:",
        "- none",
        "Refuted claims:",
        "- none",
        "Stale claims:",
        "- none",
        "Unverified claims:",
        "- none",
      ].join("\n"),
    );
  });
});
