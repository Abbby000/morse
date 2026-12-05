# State (rewrite after every slice)

Updated 2026-12-05 during the framework work. This supersedes the earlier gate-stop state.

## Active work

- Objective in force: start the framework, write necessary docs, leave a complete handoff.
- Branch: `main`, as requested by the owner. `refactor/framework` is a stale pointer at `1dcbf2a`.
- Last completed slice: B-13 Enforce client memory and render budgets. Implemented and green at the focused gate; commit pending the B-12 commit landing. Next ready slice: B-14 Terminal cleanup and remote auth plan. Waits for B-12 (implemented and green at the focused gate; commit pending).
- LOCK: absent at this handoff (removed at the final handoff boundary; not recreated).

## Commits on main

| Hash      | Slice | Content                                                                                         |
| --------- | ----- | ----------------------------------------------------------------------------------------------- |
| `56471f6` | B-01  | Session Protocol interface, 4 tests                                                             |
| `1dcbf2a` | B-02  | Execution Protocol interface, 5 tests                                                           |
| `d686db5` | B-03  | Boundary envelope validation, 6 tests                                                           |
| `ed2842d` | B-04  | Version handshake and negotiation, 5 tests                                                      |
| `dc53893` | B-05  | Protocol ADR, framework progress doc, decision record                                           |
| `c8d34b8` | B-06  | Golden transcript fixture and test, 3 tests                                                     |
| `44a82cf` | B-07  | Fake surface harness, 5 tests                                                                   |
| `9d3d74f` | B-08  | Benchmark harness and baseline, 4 tests                                                         |
| `77e1ea3` | DOC   | Transferable patterns from the grok-build reference                                             |
| `fd7cc07` | A-01  | Policy enforcement point interface, dispatch, 3 tests                                           |
| `f09e6ed` | B-09  | CLI launcher, 1 test, 2 files                                                                   |
| `264ff4a` | B-10  | Kernel long-lived process, 1 test, 2 files                                                      |
| `9d1925a` | B-11  | Local socket backend, 1 test, 2 files                                                           |
| `80190a5` | TUI   | Add /compact and /resume commands to the TUI (concurrent writer)                                |
| pending   | B-12  | Make the TUI a thin client, focused green, slice commit pending the full-suite hook             |
| pending   | B-13  | Enforce client memory and render budgets, focused green, commit pending the B-12 commit landing |

Ten earlier slices remain `done (carried over)` with commit hashes in `backlog.md`.

## Verification

- Final gate at the workstream boundary, 2026-12-05, all exit 0: `bun test` -> 842 pass, 0 fail, 122 files, 3950 assertions; `bun run check` -> no type errors in 332 files, then `check:scripts` passes; `bun run scripts/verify-stack.ts` -> `verify-stack: OK (manifest matches reality)`; `bun run boundaries` -> `boundaries ok`; `bun run docs:check` -> generated files ok, 3 pass, 0 fail.
- Focused gates, resumed session 2026-12-05: B-12 thin TUI client -> `bun test apps/cli/src/tui/client.test.tsx` -> 2 pass, 0 fail, 3 assertions; `bun run check` -> clean at 343 files; `bun run scripts/verify-stack.ts` -> OK; `bun run boundaries` -> ok; `bun run docs:check` -> ok. B-13 perf budgets -> `bun test check-perf-budgets.test.ts` -> 2 pass, 0 fail; `bun check-perf-budgets.ts --metric client-idle-rss,client-peak-rss,render-rate` -> exit 0; `bun run check` -> clean at 346 files; `bun run scripts/verify-stack.ts` -> OK; `bun run boundaries` -> ok; `bun run docs:check` -> ok. Full pre-commit hook suite not green for the pending B-12 commit (flaky streaming markdown test).

## Remaining framework work

- B-14 Terminal cleanup and remote auth plan. Waits for B-12 (implemented and green at the focused gate; commit pending). The plan is not a remote surface.
- WS-C thin ontology on the same gate. Starts after A-13; C-03 waits for A-01.
- WS-D, WS-E and WS-F follow.

## Decisions still needed

- D-08 to D-24 in `.agents/work/doc-issues.md`. D-11, D-12, D-13, D-16 and D-19 block framework and surface work.
- MCP and LSP verification or deliberate rejection in the B-05 ADR follow-up.
- Windows memory measurement source for the benchmark harness.
- Protocol version policy. Confirm before a second surface uses the ADR version.

## Concurrency note

Other agents edited `packages/ui/src/`, `apps/cli/src/tui/`, and `.agents/work/parity-tracker.md` and `.agents/work/test-accountability.md` during this work. The writer landed `80190a5` on `main` during the framework session; all framework commits sit below it in `main`'s history. All my commits used path-specific staging so their work was not included. Check `git status` and `git log` before committing.

## Files current

`LOCK`, `state.md`, `log.md`, `verify.md`, `HANDOFF.md`, `session-recap.md`, `01-reconciliation.md`, `preservation.md`, `00-orientation.md`, `requirements.md`, `backlog.md`, `slices/*.md`, `doc-issues.md`, `followups.md`, `install-decision.md`, `generate-plan.ts`, `docs/framework-progress.md`, `docs/adr/0001-session-protocol.md`.
