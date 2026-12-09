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

## Wave alignment vs Temp/100x/08 (added 2026-12-09)

Serial spine: `P0 -> P1 -> P2 -> P4 -> C1 -> C3 -> C4` (08:119). One owner at
a time; everything else fans out. Status of every wave slot:

| Wave | Slot | State | Evidence / owner |
| ---- | ---- | ----- | ---------------- |
| 0 | P0 protocol split | LEFT — deferred | Serial spine head; needs manifest-wide change (`architecture.json`, snapshot, modules) while other session is active. One owner, when tree is quiet. |
| 0 | A2 mandatory pep | LEFT — blocked | `agent/types.ts` + hosts are dirty in other session (their t8/output-store audit). |
| 0 | E0 checkers wired-or-parked | LEFT — likely other session | `scripts/check-static.ts` went dirty mid-session; observable progress there may already be theirs. Re-audit after it settles. |
| 0 | D0 ADR-0002 | IN PROGRESS (this session) | ADR file under `docs/canonical/adr/`; records P0 decision + opencode removal. |
| 1 | P1 event stream/seq/replay | PARTIAL (core done) | `events/stream.ts` `createEventLog`: monotonic seq from 1, exclusive replay, subscribe; wired into P2 handler `eventsFrom` (this commit). 59/59 events+protocols, boundaries ok. LEFT: journal adoption (journal.ts dirty, other session), persistent reader/writer (P4). Wave-1 exit PROVEN: `protocols/session-handler.integration.test.ts` drives a real `KernelProcess` through handshake/create/submit/replay/reattach-by-seq (20/20 with handler+kernel suites). |
| 1 | P2 session handler (12 methods) | PARTIAL (dispatch done) | `protocols/session-handler.ts`: all 12 dispatched. Wired: version, handshake, create/resume/fork/list, turn.submit -> `kernel.runTurn`, eventsFrom (buffered replay), capabilities.list -> injected `CapabilityRegistry` dep (this commit; hook overrides, NI when both absent). Typed `not_implemented` awaiting seams: turn.interrupt (P4/A5), approval.respond (A8), mode.set, world.query (A7), ledger.get (A3), checkpoint.restore. No semantics invented (stop-condition honored). |
| 1 | C0 `@morse/client` contract | LEFT | Depends on P0 package split decision (D0 first). |
| 1 | A4 caps/checkpoints | PARTIAL | Cap-at-dispatch pre-existed (`tools/index.ts:160`); expand tool DONE this commit (`tools/expand.ts`, registered, TOOL_EXPORTS entry, pin+README updated; tools suite 88/88). Checkpointed adapter tools LEFT. Host `outputStore` wiring is other session's t8 audit. |
| 1 | E3 eval repeats/variance | DONE `f48c610` | `--repeat`, pass counts, duration mean/stddev. |
| 2 | P4 kernel daemon/socket | PARTIAL | `KernelProcess.runTurn` wired (`f48c610`); NDJSON transport seam DONE: `protocols/transport-socket.ts` over byte-stream interface, built on `socket-frames.ts` (no duplication), reconnect replay proven; handler live-tail race fixed. LEFT: real socket listener/daemon, reattach recovery across processes. |
| 2 | C1 TUI thin client | PARTIAL | Live-text cap done (`f48c610`); thin-client transport LEFT. |
| 2 | C2 classic hardening | LEFT — blocked | `classic/repl*` dirty in other session. |
| 2 | A3 acceptance/ledger | LEFT — blocked | `core/src/verify/*` dirty in other session. |
| 2 | A7 pack loader/spans | LEFT — blocked | `ontology/packs/*` dirty in other session. |
| 3 | E2 perf harness + baselines | PARTIAL | Bench-harness fixed (`97e8588`); committed baseline `perf/baselines/cli.json` + parked-gate note `perf/README.md` (checker fails render-rate 3064-8590 vs budget 30 by design — fake dispatch != renders; wire gate only after C3 real-surface). Bench now mkdirs `--json` paths. |
| 3 | P3, A5, A8, C3 | LEFT | Depend on W1/W2 spine. `--surface` parse (W1 seam for C3) done in `f48c610`. |
| 4-5 | P5 P6 C4 A6 A9 E4 / C5 C7 A12 C6 mesh | LEFT (P5 partial) | P5 pulled forward by user direction: server SSE replay DONE this round (`apps/server`: buffered events seq 1.., `id:` frames, `?since=`/`Last-Event-ID`, cap 1000). LEFT: WS transport, scoped auth/tenancy (P6), rest downstream of spine. |

Next focus order for this session: D0 done -> P2 done -> A4-expand done ->
P1 core done -> Wave-1 exit proven (`71035c2`) -> P4 transport leaf (NDJSON
framing over byte-stream interface, subagent) -> P4 socket daemon ->
P0 (spine head, quiet tree) -> journal adoption. E0/A2/C2/A3/A7 stay
with the other session until their dirty zones settle.

## Claimed-by-other-session zones (not touched by this session)

`packages/core/src/{agent,context,verify,ontology}`, `packages/connect/src/model-adapter`,
`apps/cli/src/classic/repl*`, `evals/{fault-injection,injection}*`,
`scripts/check-report.test.ts`, `.agents/work/slices/*`.

Exception to watch: task 7 (opencode removal) will need edits inside
`model-adapter/*` if it references opencode protocols. Those edits are
flagged here in advance; survey lists exact sites before anyone edits.
