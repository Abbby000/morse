# WS-C ontology audit (C-01..C-08)

Reported by explore subagent `ses_daf45f5ceffegypSRDMxd2EPD3` (second pass,
HEAD `4496a8f`), saved by the parent. Supersedes the earlier inline pass at
`0ce3694`; the two agree on statuses. Read-only audit 2026-12-07.

Committed at HEAD: `ontology/packs/*`, `ontology/constraints.ts`,
`agent/invariants.test.ts`, `agent/approval.ts(+test)`, `verify/report.ts`,
`scripts/replay.ts(+test)`, `scripts/check-pack-evals.ts(+test)`. Staged
uncommitted (another session): `ontology/constraints.test.ts`, `ontology/index.ts`,
`policy/pep.test.ts`, `verify/index.ts`, `verify/report.test.ts`,
`verify/replay.ts(+test)`, `ontology/sanitize.ts(+test)`, `ontology/projection.ts`.

| ID | Status | Evidence | Recommended next action |
| --- | --- | --- | --- |
| C-01 core pack | **done** (slice scope) | `packs/core.ts` + test, committed `6a6d55f`; nine type names; `bun test packages/core/src/ontology/packs` -> 6 pass (2 core + 4 code-workspace). | Record evidence in `test-accountability.md`; add `packs/README.md`; design wants relations and typed constraints (entries are prose). |
| C-02 code-workspace pack | **done** (slice scope) | `packs/code-workspace.ts` + test, committed; four entity types, `extends: "core"`; ReadReceipt/checkpoint assertions are `String.includes` prose checks. | Same evidence recording; consider typed constraints. |
| C-03 constraint engine feeding the PEP | **partial** | `constraints.ts` committed: typed constraints, implicit deny-unless-annotated, chaining cap 8, `constraintPep`. 14 pass; pep 3 pass. Gap: `constraintPep` used only by tests and `invariants.test.ts`; no host composes it, no pack loads at runtime, pack capability strings are not real tool ids. | Wire `constraintPep(pep, [CORE_PACK, CODE_WORKSPACE_PACK])` in host composition; end-to-end test that an unannotated tool is denied; map capability ids. |
| C-04 invariant suite from ontology constraints | **partial** | `invariants.test.ts` 23 pass. Only lines 603-659 use `constraintPep` + a fixture pack; the rest use hand-written policies. The design's "same suite twice, code- and pack-sourced, identical verdicts" run does not exist, and the suite was modified rather than left unchanged. | Parameterize the suite over both PEP sources and assert identical verdicts, after C-03 is wired. |
| C-05 scoped expiring allow-always approvals | **partial** | `approval.ts` committed: `createScopedApprovals({now})`, TTL grants, expiry boundary 1499/1500, 19 pass, 94 expect. Gap: never used outside its own file; `apps/cli/src/approve.ts:145-186` still uses a plain `Set` with no TTL; the "ledger" is an in-memory array, not the session ledger, and expired grants are pruned. | Integrate into the CLI approvals and write grants/expiry to the session journal; add an integration test. `approve*` is another session's path, coordinate first. |
| C-06 ledger-derived report with unverified section | **partial** | `verify/report.ts` committed `ee5a593`: verified/refuted/stale/unverified split, explicit unverified section; 6 pass; `scripts/check-report.ts` prints four sections, exit 0. Gap: the ledger is the in-memory `VerificationLedger`; the protocol lists `ledger.get` but nothing implements it, so no recorded session ledger feeds the report. | Implement `ledger.get` (persist the verification ledger) and make check-report consume a recorded ledger with a fixture test. |
| C-07 session replay from ledger verifies | **partial** | (a) committed `scripts/replay.ts(+test)` `208972a`: CLI verifies the 4-event fixture, runComplete none recorded; 16 pass with pack-evals. (b) staged `verify/replay.ts(+test)`: 6 pass. Gap: `verifyReplay` folds the same input twice (self-referential), and journal and ledger are not replayed together. | Commit (b), combine journal fold + ledger diff in one `--verify`, extend the fixture with a recorded run_complete so a wrong fold is detectable. |
| C-08 pack quality gate | **done** (slice scope) | `scripts/check-pack-evals.ts(+test)` committed `208972a`; `pack evals: ok`, exit 0; 10 gate tests pass. Not in `check-static.ts` (the slice says CI wiring is a separate config slice). | Wire into static when the config slice lands; add an eval that actually exercises core (the gate proves a mention only). |

Commands: packs 6 pass; constraints 14; pep 3; invariants 23; approval 19;
report 6; replay (verify) 6; scripts replay + pack-evals 16; replay CLI exit 0;
pack-evals ok; check-report exit 0. `boundaries` and `docs:check` green. Main
type check green in 408 files; `check:scripts` and `verify-stack` red on the
missing `@typescript/native`/`tsc` install from the in-flight TypeScript 6
migration.

Stale records: `parity-tracker.md:17` still says ontology "open (partial) ... 6
tests"; requirements REQ-002/013/014/019/025/035/039/042/043 still pending; all
C checkboxes unchecked; no C evidence in `test-accountability.md`.

Summary: 3 done at slice scope (C-01, C-02, C-08), 5 partial (C-03, C-04, C-05,
C-06, C-07). Top three: C-03, C-04, C-05.
