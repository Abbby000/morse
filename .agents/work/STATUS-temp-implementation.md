# Task status board — Temp/ implementation (session started 2026-12-09)

Owner session: the parity-check session (`Temp/parity-index-2026-12-09.md`).
Other session (slices/H work): if a task below is IN PROGRESS, its files are
claimed by this session — please don't edit them. If you need one, flip its
status to CONFLICT and note why; this session reads this file before staging.

## Status legend

- PICKED: claimed, subagent/owner working, files below are owned.
- DONE: implemented + focused tests green, pending commit by owner session.
- COMMITTED: pushed to origin/main.
- CONFLICT: collision risk found; coordination needed.

## Tasks picked from Temp/ findings

| # | Task (Temp source) | Files owned | Status |
| - | ------------------ | ----------- | ------ |
| 1 | Wire kernel `runTurn` (`kernel/process.ts` stub, 00/01/03-A1) | `packages/core/src/kernel/process.ts`, `process.test.ts` | DONE (6/6 kernel tests pass; tsc clean) |
| 2 | Direct tests for opencode-hybrid fallback (04) | `packages/connect/src/protocols/opencode-hybrid.test.ts` | DONE (20/20) — superseded by task 7 |
| 3 | Fix `bench-harness` ignored flags + zeroed metrics (09) | `scripts/bench-harness.ts` (+ its test) | PICKED (subagent running) |
| 4 | Evals runner repeat + variance (04/09) | `evals/runner.ts`, `evals/runner.test.ts` | DONE (8/8) |
| 5 | Parse + validate CLI `--surface` flag (05b) | `apps/cli/src/args.ts`, `args.test.ts`, `scripts/api-snapshot.json` | DONE (34/34; snapshot records only `--surface`) |
| 6 | Cap live streaming text in TUI reducer (05a) | `apps/cli/src/tui/state/state.ts`, `state.test.ts` | DONE (30/30) |
| 7 | Remove opencode adapters entirely; Codex = sole adapter (user directive 2026-12-09) | TBD by survey — `packages/connect/src/protocols/opencode-*` at minimum | PICKED (survey first; do not edit connect files until survey lands) |

## Claimed-by-other-session zones (not touched by this session)

`packages/core/src/{agent,context,verify,ontology}`, `packages/connect/src/model-adapter`,
`apps/cli/src/classic/repl*`, `evals/{fault-injection,injection}*`,
`scripts/check-report.test.ts`, `.agents/work/slices/*`.

Exception to watch: task 7 (opencode removal) will need edits inside
`model-adapter/*` if it references opencode protocols. Those edits are
flagged here in advance; survey lists exact sites before anyone edits.
