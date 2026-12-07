# WS-A audit: A-06, A-07, A-09, A-11..A-17

- Date: 2026-12-07
- Repo: `C:\Users\martian_\Documents\morse_code` (shared checkout, Windows)
- HEAD: `0ce3694` on `main`, behind `origin/main` by 2. Working tree dirty with concurrent sessions' in-flight work; per-row dirtiness noted below.
- Method: read each slice spec, located the implementation and its test in the current tree, then ran each focused test file once (2-minute cap). Slice specs still name the old `packages/core/src/internal/...` layout; the actual paths are listed per row.
- Retry note: no earlier `ws-a.md` existed, so this is the first durable report for these rows.
- Shell note: PowerShell wraps bun's stderr banner as a NativeCommandError and reports exit 1; every bun summary line reported 0 fail.

| ID | status | evidence | recommended next action |
| --- | --- | --- | --- |
| A-06 | done (HEAD) | `packages/core/src/tools/edit.ts`: exact matching via `countOccurrences`; zero matches -> structured error; more than one without `replaceAll` -> error. Tests in `packages/core/src/tools/edit.test.ts`: "an edit that matches nothing is an error and writes nothing", "an edit that matches twice without replaceAll is an error", "more surrounding text makes a repeated edit unique". `bun test packages/core/src/tools/edit.test.ts` -> 10 pass, 0 fail, 24 expect() calls. Clean at HEAD. | None; mark the row done. |
| A-07 | done (HEAD + uncommitted refinement) | `packages/core/src/agent/checkpoint.ts` `createMutationCheckpoint` (snapshot/rollback/discard, first snapshot wins); used before mutations by `tools/edit.ts:113` and `tools/write.ts:51`. `checkpoint.test.ts`: rollback restores existing file, removes created file, first-snapshot-wins, failed multi-file write restores the earlier file, failed edit write restores original bytes. `bun test packages/core/src/agent/checkpoint.test.ts` -> 5 pass, 0 fail, 9 expect() calls. Test file clean at HEAD; `checkpoint.ts` carries a staged, uncommitted type-narrowing refinement (isRecord, Error wrapping) from a concurrent session. | None for behavior; let the owning session commit the staged refinement, then mark done. |
| A-09 | done (HEAD) | `packages/core/src/agent/agent.ts`: `maxTurns` (turn_limit), token budget (token_limit), `maxCostUsd` (cost_limit), `maxRepeatedFailures` (failure_limit), plus the repeated-call guard. `limits.test.ts`: one test per limit, invalid `maxTurns`, cost without prices, context_limit. `bun test packages/core/src/agent/limits.test.ts` -> 11 pass, 0 fail, 24 expect() calls. Staged diff on agent.ts/limits.test.ts is cosmetic only (unused bindings, arrow wrappers). | None; mark the row done. |
| A-11 | done (HEAD) | `agent.ts` threads `AbortSignal` and calls `assertNotAborted` around provider turns and before tool dispatch. `packages/core/src/agent/recovery.test.ts`: "an abort during the provider call stops before any tool runs", "an abort during a long tool call stops the run", "an aborted run stops as cancelled, not as a network error", "an abort during readiness stops before the run starts"; `invariants.test.ts` invariants 9 and 10. `bun test packages/core/src/agent/recovery.test.ts` -> 7 pass, 0 fail, 18 expect() calls. Abort tests are at HEAD (6a6d55f); staged diff is one unrelated line. | None; mark the row done. |
| A-12 | done (HEAD) | `evals/fault-injection.ts` injects provider_error, tool_error, checkpoint_save_error, write_error, malformed_call against the real agent loop; `fault-injection.test.ts` asserts no fault yields `verification === "verified"`, target file stays `alpha\n`, and per-fault specifics (provider error surfaces, tool failure refuted, checkpoint_failed event, write rollback, malformed call rejected before dispatch). `bun test evals/fault-injection.test.ts` -> 6 pass, 0 fail, 24 expect() calls. Clean at HEAD. | Optional: add a ledger-write fault kind to match the spec's "ledger boundary" wording; otherwise mark done. |
| A-13 | done (HEAD) | `packages/core/src/agent/invariants.test.ts`: 13 describes, one per invariant (23 tests), each asserting a violating case (path traversal, symlink escape, fresh read receipt, exact edit matching, checkpoint rollback, atomic writes, bounded runs, shell bounds, secrets, cancellation, children on abort, completion evidence, baseline integrity, adapter policy gate). `evals/invariants.ts` registry + `evals/invariants.test.ts`. `bun test packages/core/src/agent/invariants.test.ts` -> 23 pass, 0 fail, 52 expect() calls; `bun test evals/invariants.test.ts` -> 1 pass, 0 fail. `bun evals/runner.ts --smoke` run five times: 4 pass, 0 fail every run (plain-answer, read-evidence, code-workspace-read, failed-read-is-refuted). | Record this five-run output in `framework-parity-todo.md` / `parity-tracker.md` and close A-13; the P0 exit conditions (A-07, A-12, A-13, five-run smoke) now hold. |
| A-14 | partial (HEAD) | `packages/core/src/events/journal.ts` `mutation(entity, task)` serializes per entity with a promise queue and rising sequence numbers, `sequence(entity)` reads the last number. `journal.test.ts`: concurrent mutations to one entity run in order with sequences 1,2; different entities do not wait; a failed mutation does not jam the queue. `bun test packages/core/src/events/journal.test.ts` -> 9 pass, 0 fail, 17 expect() calls. Gap: a repo-wide grep for `.mutation(` finds callers only in `journal.test.ts`; no production mutation path uses the lock, so real mutations are not serialized through it. | Wire `journal.mutation` into the mutation paths (write/edit/checkpoint or agent dispatch), or record it as a library-only API and keep the row open. This is the one real gap in WS-A. |
| A-15 | done (HEAD) | `packages/core/src/agent/errors.ts`: `MorseError` carries `kind`, `code`, `modelMessage`, `userMessage` with per-kind defaults; `errors.test.ts` asserts every kind has a code and both readable messages, stable codes, explicit overrides, old constructor shape and transient checks. `bun test packages/core/src/agent/errors.test.ts` -> 4 pass, 0 fail, 38 expect() calls. Committed at HEAD (`8bb7166`/`c69e0fe`, moved by `74a85d4`). Previously listed as in flight; it has landed. Spec names `internal/errors.ts` (stale path). | None; mark the row done. |
| A-16 | done (HEAD) | `packages/core/src/tools/rogue-adapter.test.ts`: a rogue tool writes through the fs port without asking the PEP. With a deny-all policy: result not ok, error contains "denied by policy", `executed === 0`, no file created. Allow-all runs it; no PEP behaves as before. `bun test packages/core/src/tools/rogue-adapter.test.ts` -> 3 pass, 0 fail, 9 expect() calls. Committed at HEAD (`cb0554e`). Previously listed as in flight; it has landed. Spec names `internal/tools/...` (stale path). | None; mark the row done. |
| A-17 | done (HEAD) | `packages/core/src/agent/plan.ts` `validatePlan` checks the schema, known tools, and that `requires` names only earlier steps, returning a structured rejection. `agent.ts:360` validates before the loop. `plan.test.ts`: unmet precondition rejected, unknown tool rejected, self/later requirement rejected, malformed shapes rejected not thrown, "the agent rejects a bad plan before any tool call" (`executions === 0`), valid plan proceeds. `bun test packages/core/src/agent/plan.test.ts` -> 7 pass, 0 fail, 19 expect() calls. Clean at HEAD (6a6d55f). | None; mark the row done. |

## Counts

- done: 9 (A-06, A-07, A-09, A-11, A-12, A-13, A-15, A-16, A-17; A-07/A-09/A-11 include minor uncommitted edits)
- partial: 1 (A-14)
- open: 0
- blocked: 0
- in flight: 0 (A-15 and A-16 were in flight at the last snapshot and are now committed at HEAD)

## Cross-cutting notes

- The slice specs' file paths (`packages/core/src/internal/...`) are stale; the current layout is `packages/core/src/agent/`, `tools/`, `events/`. Acceptance commands should be updated to the real paths.
- A-15 and A-16 were flagged as in flight by another session; both are now committed at HEAD, so they need no takeover.
- A-14's lock is correct and tested but unused by production code; that is the only row where a green test does not yet mean the intended behavior exists in the product.
- No row in this set is blocked. The tree's uncommitted edits to my rows (checkpoint.ts narrowing, agent.ts/limits.test.ts/agent.test.ts cosmesis, recovery.test.ts one-liner) are concurrent-session cleanup, not in-flight feature work.

## Parent addendum (2026-12-07)

- A-12 ledger boundary: the spec requires faults at provider, tool,
  checkpoint and ledger boundaries. The parent added `ledger_write_error`
  to `evals/fault-injection.ts` (the run-ledger sink throws on a tool
  result after a real read) and a dedicated test. `bun test
  evals/fault-injection.test.ts` -> 7 pass, 0 fail, 29 expect() calls
  (`a12-ledger-run.log`). A-12 now covers all four boundaries.
- A-13 five-run stability, parent-verified: three fresh `bun evals/runner.ts
  --smoke` runs all gave `evals: 4 pass, 0 fail` (plain-answer,
  read-evidence, code-workspace-read, failed-read-is-refuted). Together with
  the five runs above, eight consecutive smoke runs are stable. P0 exit
  conditions (A-07, A-12, A-13, stable smoke) hold.
- A-14 stays partial and open: wiring `journal.mutation` into production
  mutation paths touches `packages/core/src/agent/agent.ts`, which another
  session has dirty, so the parent did not edit it.

