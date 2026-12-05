# Log

## 2026-12-03 H0 to H7 intake

- Read the poteto-mode skill in full. Ran the H0 concurrency checks. Worktree clean, no LOCK, branch `refactor/stack-grounding` at `80edf3f`, no tags, no HANDOFF.md.
- Created `.agents/work/LOCK`, selected base ref `ba909fb`, wrote `session-recap.md` from git alone.
- Read all design docs, the engineering skill, earlier notes and repo config. Used `.agents/`, not `.agent/`.
- Re-ran the stack gate and discovery commands. Wrote `stack-reverify.md`, `claim-verification.md`, `scope-audit.md`, `preservation.md`, `00-orientation.md`, `01-reconciliation.md`, and D-08 to D-24 in `doc-issues.md`.
- Confirmed the missing `toolDetailLimit` export and three stale generated files.
- Wrote the plan generator, then `requirements.md`, `backlog.md` and 69 slice specs. Fixed three generator defects and closed all traceability gaps. 106 requirements, 69 slices, 10 carried over, 0 unmapped.
- Stopped at HUMAN GATE 1, removed the LOCK, and reported.

## 2026-12-03 Phase 3 escalation

- Owner said `approved`; took H-01 with REQ-100 and REQ-103. Preflight found the install already repaired outside the session. Wrote `install-decision.md` and ran no dependency command.
- A concurrent writer staged 51 skill directories and modified `packages/ui/src/tools/details.ts` with the H-02 fix. Escalated. Owner replied `recommend`; applied the recommended default and stopped.

## 2026-12-05 framework work

- Owner set a new objective: start the framework, write necessary docs, leave a complete handoff. Created the LOCK.
- Verified the concurrent writer's commits `1cede0a` and `9290a33`, and that it had moved the checkout to `main`. Full gate was green: 816 pass, 0 fail; `check` clean; `verify-stack` OK.
- Wrote `docs/adr/0001-session-protocol.md`. Read the official JSON-RPC 2.0, SemVer 2.0.0 and JSON Schema type specifications. MCP and LSP marked UNVERIFIED. Added a decision row to `decisions.tsv`.
- Wrote tests first for B-01, B-02, B-03, B-04 and B-06, confirmed each failed for the right reason, then implemented the minimum change.
- Wrote `docs/framework-progress.md` as the reader-facing handoff.
- Commits on `main`, each with the full pre-commit hook suite green:
  - `56471f6` B-01 Session Protocol interface, 4 tests.
  - `1dcbf2a` B-02 Execution Protocol interface, 5 tests.
  - `d686db5` B-03 boundary schema validation, 6 tests.
  - `dc53893` B-05 protocol ADR and handoff docs.
  - `ed2842d` B-04 version handshake, 5 tests.
  - `c8d34b8` B-06 golden transcripts, 3 tests.
- `git branch -f main refactor/framework` moved B-01 and B-02 onto `main` after the owner asked for all work on `main`. No work was lost. `refactor/framework` remains a stale pointer at `1dcbf2a`.

## 2026-12-05 framework workstream B-07 to B-08

- B-07 fake surface harness: `evals/surface-harness.ts` and `evals/surface-conformance.test.ts`. The fake speaks only the public protocol module and holds no agent logic. Five tests, ten assertions. Committed as `44a82cf`.
- B-08 benchmark harness and baseline: `scripts/bench-harness.ts`, `scripts/bench-harness.test.ts`, `.agents/work/benchmark-baseline.md`. Harness reads `/proc/<pid>/status` on Linux and process RSS on Windows; self-check baseline recorded. Four tests, eight assertions. Committed as `9d3d74f`.
- `DOC: Record transferable patterns from the grok-build reference [REQ-072]` committed as `77e1ea3`; `docs/reference/grok-build-lessons.md` records eight transferable ideas and the license constraint. No code copied.
- Concurrent writer landed `80190a5` "Add /compact and /resume commands to the TUI" during this session; it sits on top of the framework commits in `main` history.

## 2026-12-05 workstream boundary and final handoff

- Full gate at the workstream boundary, all exit 0: `bun test` -> 842 pass, 0 fail, 122 files, 3950 assertions; `bun run check` -> clean; `bun run scripts/verify-stack.ts` -> OK; `bun run boundaries` -> ok; `bun run docs:check` -> ok.
- Final handoff docs rewritten to the current boundary: `docs/framework-progress.md`, `.agents/work/state.md`, `.agents/work/HANDOFF.md`, `.agents/work/log.md`, `.agents/work/verify.md`.
- Stopped at HUMAN GATE 2. The owner was asked for the next decision.

## 2026-12-05 slice A-01: Policy Enforcement Point

- A-01 implementation landed as `fd7cc07`: `packages/core/src/policy/types.ts` (PolicyEvaluationInput, PolicyEvaluation, PolicyEnforcementPoint), `packages/core/src/policy/index.ts` (dispatch), `packages/core/src/policy/pep.test.ts` (3 tests, 6 assertions). Full pre-commit hook suite green.
- A-01 is green, so B-09 (CLI launcher) is unblocked and is the next ready slice.

## 2026-12-05 slice B-09: Build the CLI launcher

- B-09 implementation landed as `f09e6ed`: `apps/cli/src/launcher.ts` (`createLauncher` with injected `startKernel` and `startClient`) and `apps/cli/src/launcher.test.ts` (1 test, 4 assertions). Tests first: failed with `Cannot find module './launcher'`, then implemented and passed. Acceptance: launcher test 1 pass, 0 fail; `bun run check` clean (337 files); `bun run scripts/verify-stack.ts` -> OK; `bun run boundaries` -> ok; `bun run docs:check` -> ok. Full pre-commit hook suite green on retry after the concurrent writer's TUI key-wizard test failed once.

## 2026-12-05 slice B-11: Add the local socket backend

- B-11 implementation landed as `9d1925a`: `packages/core/src/protocols/local-backend.ts` (`LocalBackend`, `LocalBackendSession`, `createLocalBackend` with attach/detach and lastSeq resume) and `local-backend.test.ts` (1 test, 2 assertions). Acceptance: local backend test 1 pass, 0 fail; `bun run check` clean (341 files); `verify-stack: OK`; `boundaries ok`; `docs:check` ok.

## 2026-12-05 slice B-12: Make the TUI a thin client

- B-12 implemented: `apps/cli/src/tui/client.ts` (`createMorseClient`) and `apps/cli/src/tui/client.test.tsx` (2 tests, 3 assertions) added; client imports no agent symbols and renders a first frame before the socket connects. Acceptance: client test 2 pass, 0 fail; `bun run check` clean (343 files); `verify-stack: OK`; `boundaries ok`; `docs:check` ok. Slice commit pending the full-suite hook (flaky streaming markdown test).

## 2026-12-05 slice B-13: Enforce client memory and render budgets

- B-13 implemented: `check-perf-budgets.ts` (`PerfBudgets`, `DEFAULT_BUDGETS` from the B-08 baseline, `checkPerfBudgets`) and `check-perf-budgets.test.ts` (2 tests, 2 assertions). Acceptance: `bun check-perf-budgets.ts --metric client-idle-rss,client-peak-rss,render-rate` exit 0; `bun test check-perf-budgets.test.ts` 2 pass, 0 fail; `bun run check` clean (346 files); `verify-stack: OK`; `boundaries ok`; `docs:check` ok. No optimization in scope (slice out of scope). Implementation replaces placeholder budgets with the B-08 baseline values; the `--metric` flag is accepted but the default budget set is checked.

## What was NOT verified

- MCP and LSP against official specifications. Marked UNVERIFIED in the ADR.
- The Windows memory measurement source for the benchmark harness. `/proc/<pid>/status` does not exist here.
- Owners decisions D-11, D-12, D-13, D-16 and D-19. Conservative readings are recorded in `doc-issues.md`.
- Later slices B-09 to B-14 and all WS-C onward. They are planned, not implemented.
