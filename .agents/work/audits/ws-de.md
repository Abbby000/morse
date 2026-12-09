# WS-D / WS-E parity audit

Reported by explore subagent `ses_daf6c346affe5MOADKFJIsBf3p`, saved by the
parent (the explore session is read-only). Audited 2026-12-07 against the
working tree at local `main` = `0ce3694`. Base implementations at HEAD; dirty
tree refinements noted per row. Slice specs D-01..D-05 still point at the old
`packages/core/src/internal/...` layout; equivalent current paths are used.

| ID | Status | Evidence | Recommended next action |
| --- | --- | --- | --- |
| D-01 token attribution | **partial** | `events/journal.ts:30,72` still `usage(usage: Usage)`; `agent/types.ts:149` usage event has only `usage`. Per-turn counts + test exist (`agent/attribution.test.ts:16`, `events/journal.test.ts:140`). No `purpose`/`turnIndex`/`model`/`costUsd`; compaction usage folded into totals (`agent/agent.ts:429-435`) but never journaled. Design `04-adapters-assurance/07-routing-and-efficiency.md:26-28` requires per-purpose usage. Focused run: 32 pass, 0 fail over journal + attribution + output-cap + compaction. | Add optional `purpose`/`turnIndex`/`model`/`costUsd` to the usage event, emit compaction-summary usage, update tests; fix slice path. |
| D-02 latency attribution | **done** | `agent/types.ts:157-161` `latency {modelMs, frameworkMs}`, `:212-213` injectable `now`; computed at `agent/agent.ts:383-403,429-446`. `attribution.test.ts:81` passes. Per-tool latency out of scope per spec. | None; optionally add the retry-determinism case from `ledger-attribution-draft.md:294`. |
| D-03 tool output capped | **done** | `tools/output-cap.ts` applied in dispatch before the result enters history (`tools/index.ts:157-163`); `maxToolOutputChars`/`outputStore` wired at `agent/types.ts:79-95`; 5000-line test passes. Ranged expansion is staged by another session. | None; let the in-flight refinement land. |
| D-04 lazy capability catalog | **open** | No `catalog.ts`/`catalog.test.ts` anywhere. `capabilities/registry.ts:34` `list()` returns every grant; dispatch gates at `tools/index.ts:127-128`. `capability-gate.test.ts` covers deny-by-default (A-16), not goal-filtered projection. | Implement goal-filtered catalog projection from the pack projection (depends on C-03); add `catalog.test.ts`. |
| D-05 deterministic compaction | **partial** | `context/compaction.ts:71-91` `planCompaction` is deterministic group-keeping; 9 tests cover grouping/newest-group only. No retention assertions for goal/acceptance/plan/entities/claims; summary prompt generic (`agent/agent.ts:299-309`). `docs/canonical/architecture/03-memory-ontology/06-compaction.md:24-26` still lists this as slice work. | Add a protected-item retention set plus "same history in, same retained set out" assertions for goal/plan/entities/claims. |
| D-06 routing shadow mode | **open** | No shadow mode or off switch in `packages/connect/src`; `connections/registry.ts` is a static provider list; routing is only stable-route selection in `model-adapter/adapter.ts:13-26`. Acceptance file `packages/connect/src/registry.test.ts` does not exist. | Wrap provider selection with a shadow recorder and a global off switch; add tests. |
| D-07 ontology on/off proof | **open** | No `evals/compare.ts`/`compare.test.ts`, no `docs/ab-report.md`; `evals/runner.ts:53` parses only `--smoke`; no ontology-off mode. Kill criteria exist only in design docs (`Risk Register...md:63`; `07-routing-and-efficiency.md:16-22`). `--compare --runs 5` would silently run the normal suite, so it was not run. | Pre-register kill criteria, then build `evals/compare.ts` with an ontology-off arm and 5 runs/task; record spread and verdict in `docs/ab-report.md`. |
| E-01 trust labels | **done** | `ontology/projection.ts:73-109` labels spans by trust and splits instruction vs data; `projection.test.ts:18` passes; injection trust matrix passes (18). `sanitize.ts` hardening staged by another session. | None; let the hardening land. |
| E-02 provenance | **open** | `verify/types.ts:4-29`: `Evidence` has no provenance/trust, `ClaimInput` has only `evidenceIds`; no provenance in `verify/report.ts`; no test. Staged verify work is replay/report exports (C-07), not this row. | Add source trust (and evidence refs on observations) to ledger types without breaking the format; add a test. |
| E-03 injection suite | **partial** | `evals/injection.test.ts` passes: 18 pass, 0 fail, 260 expect. Covers trust matrix, per-case projection separation, canary placement, mixed projection; `BLOCKED_CASES` documents 4 cases missing a prompt-capture/text-span API (`evals/injection.ts:13,276-290`). It does not capture the exact model prompt. | Add a scripted-provider prompt-capture path and assert canary absence on the exact prompt; resolve blocked cases. |
| E-04 secret canary | **partial** | `scripts/check-secret-canary.ts:28-42` scans named blocks but the CLI scans only in-process `SAMPLE_BLOCKS` (`:44-76`); header says it proves nothing about a real run. `bun scripts/check-secret-canary.ts` -> `secret canary: ok`, exit 0; 3 tests pass. | Wire the scanner to a scripted agent run and captured journal/log output; add the crypto canary test or correct the slice path. |
| E-05 license/data handling | **partial** | `scripts/check-licenses.ts` + test pass; `licenses: ok`, 15 packages, exit 0 (top-level node_modules only). No license/data-handling rows in `docs/canonical/decisions.tsv`; exceptions live in the script. | Record data-handling decisions and license exceptions in `decisions.tsv` or a reviewed doc; keep the checker as the gate. |

Focused runs: 32 pass (journal+attribution+output-cap+compaction), 25 pass
(projection+injection), 18 pass (injection), 13 pass (secret canary+licenses+
verify). Canary and license CLIs exit 0.

Summary: 12 rows: 3 done, 5 partial, 4 open. Highest-value open rows: D-07
(the deciding experiment), D-06 (its prerequisite), E-02 (trust foundation).

## Second pass (subagent `ses_daf45f5a9ffenA026hIcgDLCWE`, HEAD `4496a8f`)

Same 12 rows, same tree, independently audited. Verdicts agree except:

- D-01: **done** here (per-turn counts, run totals and attribution tests pass).
  The first pass called it partial because the design wants a `purpose` field
  on usage events. Treat D-01 as done at slice scope, with per-purpose
  attribution as a design-level follow-up.
- D-03: **partial**, sharper than the first pass. The cap works and its 13
  tests pass, but `agent.ts:262-274` builds the tool context without
  `outputStore`/`maxToolOutputChars` and nothing sets them in production, so
  normal runs are uncapped. That is the biggest concrete gap in the set.
- D-05: the spec's token-per-turn perf gate does not exist in
  `check-perf-budgets.ts` (`unknown metric: tokens-per-turn`), so the slice
  gate needs correcting or implementing.
- E-05: `check-licenses.ts` is wired into `check-static.ts:39`; only the
  data-handling decision record is missing.

Counts: done 3 (D-01, D-02, E-01), partial 5 (D-03, D-05, E-03, E-04, E-05),
open 4 (D-04, D-06, D-07, E-02), blocked 0.

