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
| 1 | Wire kernel `runTurn` (`kernel/process.ts` stub, 00/01/03-A1) | `packages/core/src/kernel/process.ts`, `process.test.ts` | COMMITTED `f48c610` |
| 2 | Direct tests for opencode-hybrid fallback (04) | `packages/connect/src/protocols/opencode-hybrid.test.ts` | SUPERSEDED by #7 (deleted with opencode) |
| 3 | Fix `bench-harness` ignored flags + zeroed metrics (09) | `scripts/bench-harness.ts`, `bench-harness.test.ts` | DONE (10/10; smoke emits measured non-zero JSON) |
| 4 | Evals runner repeat + variance (04/09) | `evals/runner.ts`, `evals/runner.test.ts` | COMMITTED `f48c610` |
| 5 | Parse + validate CLI `--surface` flag (05b) | `apps/cli/src/args.ts`, `args.test.ts`, `scripts/api-snapshot.json` | COMMITTED `f48c610` |
| 6 | Cap live streaming text in TUI reducer (05a) | `apps/cli/src/tui/state/state.ts`, `state.test.ts` | COMMITTED `f48c610` |
| 7 | Remove opencode adapters entirely; Codex = sole adapter (user directive 2026-12-09) | `packages/connect/src/protocols/opencode-*` (deleted), `scripts/verify-opencode.ts` (deleted), `protocols/index.ts`, `domain.ts`, `connections/registry.ts`, `connections/manager.test.ts`, `protocols/README.md`, `protocols/transport.test.ts`, `apps/cli/src/models/*`, `apps/cli/src/tui/connect.test.tsx`, `scripts/verify-connect.ts`, `package.json`, `modules.json`, `knip.json` | COMMITTED (this commit; connect+models 33/33, modules ok, tsc clean except other session's fault-injection) |

Follow-up (not blocking): regenerate docs (`bun run docs:generate`) when the
tree is quiet — `docs/generated/*` still mention opencode; `generated-modules.md`
is currently dirty in the other session. Historical mentions in
`docs/canonical/decisions.tsv` / `server.md` left intact.

## Claimed-by-other-session zones (not touched by this session)

`packages/core/src/{agent,context,verify,ontology}`, `packages/connect/src/model-adapter`,
`apps/cli/src/classic/repl*`, `evals/{fault-injection,injection}*`,
`scripts/check-report.test.ts`, `.agents/work/slices/*`.

Exception to watch: task 7 (opencode removal) will need edits inside
`model-adapter/*` if it references opencode protocols. Those edits are
flagged here in advance; survey lists exact sites before anyone edits.
