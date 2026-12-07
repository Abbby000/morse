export type {
  ClaimInput,
  ClaimStatus,
  Evidence,
  ResolvedClaim,
  VerificationLedger,
} from "./types.ts";
export { emptyLedger } from "./types.ts";
export {
  completionStatus,
  recordClaim,
  recordEvidence,
  recordMutation,
  resolveClaims,
} from "./verify.ts";
export {
  buildReport,
  formatReport,
  type UnverifiedClaim,
  type VerificationReport,
} from "./report.ts";
export { replayVerification, type ReplayDivergence } from "./replay.ts";
