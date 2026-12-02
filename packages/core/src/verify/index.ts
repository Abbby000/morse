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
