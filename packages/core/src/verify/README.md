# verify

This folder owns claim and evidence records for run verification.
A claim states that a run criterion holds.
Evidence records support or refute the claim.
The ledger resolves claims to a status.

## Start here

| File        | Owns                                                                                   |
| ----------- | -------------------------------------------------------------------------------------- |
| `types.ts`  | `VerificationLedger`, `ClaimInput`, `Evidence` records                                 |
| `verify.ts` | `recordClaim`, `recordEvidence`, `recordMutation`, `resolveClaims`, `completionStatus` |
| `index.ts`  | Public exports                                                                         |

## Rules that matter here

Completion is verified, not claimed.
A run with acceptance criteria gets a `verification` status on its result.
Statuses are `verified`, `refuted`, and `unverified`.
No evidence means unverified.
Evidence that fails means refuted.

The agent loop builds the ledger in `../agent/agent.ts`.
Sequential tool results can count as evidence for a criterion.
Keep that wiring in the loop.
This folder owns records and resolution only.

Do not weaken resolution to get green.
A false completion must stay detectable in tests.

## Tests

```
bun test packages/core/src/verify
bun test packages/core/src/agent
bun run check
```
