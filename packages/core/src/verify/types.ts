import type { Provenance, TrustLabel } from "../ontology/types";

export type ClaimStatus = "supported" | "unsupported" | "refuted" | "stale";

/** An observation that can support or refute a claim. */
export type Evidence = {
  readonly id: string;
  readonly kind: "command" | "test" | "file" | "observation";
  readonly subject: string;
  readonly summary: string;
  readonly at: number;
  /** Present for command/test observations; non-zero means the check failed. */
  readonly exitCode?: number;
  /** Where the observation came from and how far it can be trusted. */
  readonly provenance?: Provenance;
};

/** A proposed claim before its evidence has been resolved. */
export type ClaimInput = {
  readonly id: string;
  readonly type: string;
  readonly subject: string;
  readonly evidenceIds: readonly string[];
  /** Where the claim came from and how far it can be trusted. */
  readonly provenance?: Provenance;
};

export type ResolvedClaim = ClaimInput & {
  readonly status: ClaimStatus;
  /**
   * Weakest trust among the claim's source and the evidence it resolved.
   * A claim is never more trustworthy than what produced it.
   */
  readonly trust?: TrustLabel;
};

/** Append-only record of observations, mutations and claims for one run. */
export type VerificationLedger = {
  readonly evidence: readonly Evidence[];
  readonly mutations: Readonly<Record<string, number>>;
  readonly claims: readonly ClaimInput[];
};

export const emptyLedger = (): VerificationLedger => ({
  evidence: [],
  mutations: {},
  claims: [],
});
