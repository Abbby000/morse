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
| 7 | Remove opencode adapters entirely; Codex = sole adapter (user directive 2026-12-09) | `packages/connect/src/protocols/opencode-*` (deleted), the verify-opencode script (deleted), `protocols/index.ts`, `domain.ts`, `connections/registry.ts`, `connections/manager.test.ts`, `protocols/README.md`, `protocols/transport.test.ts`, `apps/cli/src/models/*`, `apps/cli/src/tui/connect.test.tsx`, `scripts/verify-connect.ts`, `package.json`, `modules.json`, `knip.json` | COMMITTED (this commit; connect+models 33/33, modules ok, tsc clean except other session's fault-injection) |

Follow-up (not blocking): regenerate docs (`bun run docs:generate`) when the
tree is quiet — `docs/generated/*` still mention opencode; `generated-modules.md`
is currently dirty in the other session. Historical mentions in
`docs/canonical/decisions.tsv` / `server.md` left intact.

## Wave alignment vs Temp/100x/08 (added 2026-12-09)

Serial spine: `P0 -> P1 -> P2 -> P4 -> C1 -> C3 -> C4` (08:119). One owner at
a time; everything else fans out. Status of every wave slot:

| Wave | Slot | State | Evidence / owner |
| ---- | ---- | ----- | ---------------- |
| 0 | P0 protocol split | LEFT — deferred | Serial spine head; needs manifest-wide change (`architecture.json`, snapshot, modules) while other session is active. One owner, when tree is quiet. Other session has `packages/protocol|client|sdk` skeletons in worktree (uncommitted). |
| 0 | A2 mandatory pep | LEFT — blocked | `agent/types.ts` + hosts are dirty in other session (their t8/output-store audit). |
| 0 | E0 checkers wired-or-parked | LEFT — likely other session | `scripts/check-static.ts` went dirty mid-session; observable progress there may already be theirs. Re-audit after it settles. |
| 0 | D0 ADR-0002 | DONE `f6cf359` | `docs/canonical/adr/0002-protocol-package.md` accepted; decisions.tsv row; check-decisions green. |
| 1 | P1 event stream/seq/replay | PARTIAL (core done) | `events/stream.ts` `createEventLog`: monotonic seq from 1, exclusive replay, subscribe; wired into P2 handler `eventsFrom` (this commit). 59/59 events+protocols, boundaries ok. LEFT: journal adoption (journal.ts dirty, other session), persistent reader/writer (P4). Wave-1 exit PROVEN: `protocols/session-handler.integration.test.ts` drives a real `KernelProcess` through handshake/create/submit/replay/reattach-by-seq (20/20 with handler+kernel suites). |
| 1 | P2 session handler (12 methods) | DONE (12/12 wired) | `protocols/session-handler.ts`: all 12 dispatched and wired when host seams supplied (capabilities registry, kernel abort interrupt, world projection, SessionStore checkpoint load, backend approve mode.set, approval responder registry, ledgerForSession provider); each falls back to typed not-implemented without its seam. Wire-level conformance for every method in `evals/surface-conformance.test.ts` (22/22). No semantics invented (stop-condition honored). |
| 1 | C0 `@morse/client` contract | PARTIAL (precursor) | Contract precursor in core: `protocols/session-client.ts` (demux client over transport). `@morse/client` package itself waits for P0. |
| 1 | A4 caps/checkpoints | PARTIAL | Cap-at-dispatch pre-existed (`tools/index.ts:160`); expand tool DONE this commit (`tools/expand.ts`, registered, TOOL_EXPORTS entry, pin+README updated; tools suite 88/88). Checkpointed adapter tools LEFT. Host `outputStore` wiring is other session's t8 audit. |
| 1 | E3 eval repeats/variance | DONE `f48c610` | `--repeat`, pass counts, duration mean/stddev. |
| 2 | P4 kernel daemon/socket | PARTIAL | `runTurn` wired; NDJSON transport seam (`transport-socket.ts`) incl. interrupt/approval dispatch bypass (landed `21c6b91`, authored in concurrent worktree); TCP loopback listener DONE (`adapters/local/src/socket-server.ts`, real-socket round-trip + reconnect replay in core integration test; injected factory/transport due @morse/core export surface — STOP-route honored). LEFT: unix-socket decision, process daemon lifecycle/recovery across restarts. |
| 2 | C1 TUI thin client | PARTIAL | Live-text cap done (`f48c610`); session client done (`protocols/session-client.ts`, full-stack test over real kernel+transport). TUI wiring to the client LEFT pending core entry export (`SessionEvent`/`createSessionClient` in HEAD entry; other session exported `negotiate` in worktree only). Note: other session fixed the `main.ts` deep-import violation via entry export (their T8 note); current boundaries violation is their new `kernel-link.ts` deep import. |
| 2 | C2 classic hardening | LEFT — blocked | `classic/repl*` dirty in other session. |
| 2 | A3 acceptance/ledger | LEFT — blocked | `core/src/verify/*` dirty in other session. |
| 2 | A7 pack loader/spans | LEFT — blocked | `ontology/packs/*` dirty in other session. |
| 3 | E2 perf harness + baselines | PARTIAL | Bench-harness fixed (`97e8588`) + `--surface real` handler-backed mode (`45bf10b`); committed baselines `perf/baselines/cli.json` (median-of-5, other session T17) and `real.json` (median-of-5 dispatch `dec32d7`) + parked-gate note `perf/README.md` (render-rate budgets measure renders; dispatch baselines are regression signals only; wire gate only after a terminal surface is measured). Bench mkdirs `--json` paths. |
| 3 | P3, A5, A8, C3 | PARTIAL | A5: scheduler + steer mailbox + backpressure + disjoint-write admission + tool-runner glue DONE (`agent/async/`, 22/22; persistence + agent-loop dispatch integration left). P3: links registry + tap/borrow/delegate read-spawn helpers DONE (`protocols/session-links.ts`, grant ceilings, wire proofs); link.* wire methods wait for P0. A8: producer gate adapter DONE (`protocols/approval-gate.ts`); agent-loop wiring LEFT (agent zone dirty). C3: real-surface + wire conformance DONE (`evals/surface-conformance.test.ts` 22/22 incl. interrupt/approval/delegate/tap/borrow/ledger/checkpoint/mode/list/resume over transport); TTY surfaces LEFT. |
| 4-5 | P5 P6 C4 A6 A9 E4 / C5 C7 A12 C6 mesh | LEFT (P5 partial) | P5 pulled forward: SSE replay done; WS endpoint DONE (`/sessions/:id/ws`, buffered replay + live `{seq,event}` frames, bearer-gated upgrade; `handle.port` now actual bound port). LEFT: scoped auth/tenancy (P6), rest downstream of spine. |

Next focus order for this session: P2 complete (12/12) -> P1 core +
Wave-1 exit proven -> P4 transport/socket/WS done -> A5 scheduler slices
1-4 + backpressure + disjoint + tool-runner done -> P3 helpers done ->
C3 wire conformance done. Remaining in order: P0 (spine head, quiet
tree; other session has protocol/client/sdk skeletons in worktree),
journal adoption + E0 + A2 (when check-static/journal/agent-types
settle), TUI remote wiring (when entry export lands), A8 agent-loop
wiring (when agent zone settles), P3 wire methods (after P0), P6 scoped
auth, E2 gate unpark (needs terminal render measurement).

## Claimed-by-other-session zones (not touched by this session)

`packages/core/src/{agent,context,verify,ontology}`, `packages/connect/src/model-adapter`,
`apps/cli/src/classic/repl*`, `evals/{fault-injection,injection}*`,
`scripts/check-report.test.ts`, `.agents/work/slices/*`.

Exception to watch: task 7 (opencode removal) will need edits inside
`model-adapter/*` if it references opencode protocols. Those edits are
flagged here in advance; survey lists exact sites before anyone edits.

## Session ses_da57b5f0fffect22k8eyS58PEj — five picked 2026-12-09

Owner sessions above: tasks below avoid every zone claimed above.
Each worker writes its own status file `.agents/work/status-ses_da57-T<n>.md`
and edits only its owned files. The coordinator flips rows here at the end.

| # | Task (Temp source) | Worker | Files owned | Status |
| - | ------------------ | ------ | ----------- | ------ |
| T1 | Wire `outputStore` in CLI host so output cap + expand run in production (00 §4.5, parity correction) | coordinator (this session) | `apps/cli/src/agents.ts`, `apps/cli/src/agents.test.ts`, `apps/cli/src/main.ts` (hoist one store beside worldModel), `packages/core/src/index.ts` (export factory) | DONE this session (`agents.test.ts` 6/6 incl. shared-store-across-rebuild; `bun run api` ok; only type error is other session's `evals/fault-injection.ts`). One store now lives beside `worldModel` in `main.ts`, so expand refs survive reload rebuilds instead of dying with the per-agent default store. |
| T2 | Direct encoder tests for connect protocols anthropic/gemini/openai (04: encoders lack direct tests) | subagent + coordinator follow-up | `packages/connect/src/protocols/anthropic.test.ts`, `gemini.test.ts`, `openai.test.ts` (new), `openai.ts` (coordinator fix) | DONE verified by coordinator (`protocols` 22/22, `connect` 50/50, hygiene ok, baseline lint clean for these files). Tests exposed a real bug: openai stream decode keyed tool calls by delta entry position, ignoring each call's `index` field, so a later-frame second call overwrote the first. Coordinator added the cross-frame red test (failed with call_2 overwriting call_1), fixed `openai.ts:207` to key by `numberOr(raw,"index",position)` mirroring `anthropic.ts:197`, green after. |
| T3 | Test coverage for `check-modules` checker (00 §5: check-modules has no test) | subagent | `scripts/check-modules.ts`, `scripts/check-modules.test.ts` (new) | DONE verified by coordinator (`check-modules.test.ts` 5/5, `bun run modules` ok (21), `bun run check:scripts` clean). `checkModules(root)` exported, CLI under `import.meta.main` per check-boundaries pattern. |
| T4 | TUI SIGINT process handler in shell signal funnel (00 §3.2 #6) | subagent | `apps/cli/src/tui/shell/signals.ts`, `signals.test.ts`, `bootstrap.tsx` (wiring only if needed) | DONE verified by coordinator (`signals.test.ts` + `data-flow.test.ts` 10/10; only the two owned files changed; `bootstrap.tsx` needed no edit, wiring already in `shell-view.tsx:92`). Active-run SIGINT follows the SIGTERM abort-then-exit path; signal-aware exemption would need a follow-up owning `shell-view.tsx`. |
| T5 | Conformance test driving the real CLI entry via `--surface cli` (05b §3.2 #8) | subagent | `evals/surface-cli.test.ts` (new), `apps/cli/src/main.ts` (surface wiring only if missing) | DONE verified by coordinator (`surface-cli.test.ts` + `surface-conformance.test.ts` 14/14; conformance file unchanged). Headless handshake on stdio: exit 0 accept, 1 refuse, web/desktop stub lines. NOTE: `main.ts` carries both T5 surface hunks and T1 outputStore hunks — land or review them together. |

## Session ses_da57b5f0fffect22k8eyS58PEj — batch 2, five picked 2026-12-09

Same rules: each worker writes `.agents/work/status-ses_da57-T<n>.md`, edits only owned files, coordinator flips rows here. Zones rechecked clean at pickup: `core/src/{tools,capabilities}` (tools dropped this batch: needs dirty `agent/types.ts`), `tui/{state,shell}` except T4 files, `headless*`, `apps/cli/README.md`. Still avoided: kernel/process + protocols (parity session socket work), agent/context/verify/ontology/journal, classic, model-adapter, evals fault-injection/injection, check-report, slices, server, check-static.

| # | Task (Temp source) | Worker | Files owned | Status |
| - | ------------------ | ------ | ----------- | ------ |
| T6 | Surface `RunResult.verification` in headless CLI output (00 §4.4: verification has zero consumers) | coordinator | `apps/cli/src/headless.ts`, `headless.test.ts`, `apps/cli/src/main.ts` (finish callsite only) | DONE this session (`headless.test.ts` 5/5 incl. JSON `verification` field and plain-mode stderr line; `bun run check` clean in owned files, only other session's `evals/fault-injection.ts:233` errors). `finish` gained an optional verdict parameter; absent verdict keeps prior output byte-identical. |
| T7 | 200-turn TUI reducer bounds soak: settled cap + live tail bound (00 §3.2 #7, 05a gap 3) | subagent | `apps/cli/src/tui/state/state.test.ts`, `state.ts` (fix only if soak exposes unbounded growth) | DONE verified by coordinator (`tui/state` 50/50; diff only the two owned files). Soak exposed real unbounded live tail: 550-segment stream made 1100 live items pre-fix (red), `MAX_LIVE_ITEMS` bound at both creation sites post-fix (1000). Known remaining gap: calls inside one tool group still unbounded (settled accounting counts a group as one item). |
| T8 | Lazy capability catalog slice: metadata entries, on-demand load, ceiling filter (100x A10) | subagent | `packages/core/src/capabilities/catalog.ts` (new), `catalog.test.ts` (new), `index.ts` (export only) | DONE verified by coordinator (`capabilities` 8/8: 500 registrations call zero loaders, ceiling excludes ungranted). Coordinator note: T8's boundaries run exposed a batch-1 T5 violation (`main.ts` deep-imported `@morse/core/protocols`); coordinator fixed it by exporting `negotiate`/`SessionProfile` from core root and importing from `@morse/core` in `main.ts`. `bun run boundaries` now ok, `bun run api` ok, surface suites still 14/14. |
| T9 | End-to-end type-ahead driven test: queued submit starts next run (05a gap 5) | subagent | `apps/cli/src/tui/shell/flows.test.ts` (or new test file in same folder), `use-effects.ts` (fix only if test exposes wiring bug) | DONE verified by coordinator (`tui/shell` 29/29 in coordinator run; diff is +21 lines in `flows.test.ts` only, `use-effects.ts` untouched — submit effect wiring proven correct, no bug). |
| T10 | Fix stale paths in apps/cli README (00 §5: points at `src/repl.ts`, nonexistent `src/connect.ts`) | subagent | `apps/cli/README.md`, `apps/cli/src/**/README.md` (same stale refs only) | DONE verified by coordinator (diff is 4 lines in `apps/cli/README.md` only: classic files to `src/classic/*`, `src/connect.ts` to `src/connect/bridge.ts`; coordinator reran extraction lever: 91 paths checked, 0 missing; six subfolder READMEs needed no edit). Remaining docs-test failure at the time named a deleted verify script reference in this board, owned by the parity session; coordinator later stripped that path token from this file. |

## Session ses_da57b5f0fffect22k8eyS58PEj — batch 3, ten picked 2026-12-09

Same rules, batch 2 lessons applied. Worker status files `status-ses_da57-T<n>.md`. Spawn cap six subagents at once (06-workstreams): T12–T17 spawn now, T18–T20 spawn as slots free (queued below). Zones rechecked clean at pickup; still avoided: kernel + protocols socket work, agent/context/verify/ontology/journal, classic, model-adapter, server, check-static, check-report, replay, fault-injection/injection evals, slices. Batch 1–2 files stay untouched by batch 3 workers except T11 (coordinator continuity on own `signals.ts`).

| # | Task (Temp source) | Worker | Files owned | Status |
| - | ------------------ | ------ | ----------- | ------ |
| T11 | TUI crash handlers `uncaughtException`/`unhandledRejection` in signal funnel (05a gap 4 remainder) | coordinator | `apps/cli/src/tui/shell/signals.ts`, `signals.test.ts`, `shell-view.tsx` (install beside termination signals; verified clean at claim) | DONE this session (`tui/shell` 32/32 incl. 3 new crash tests; hygiene ok; type errors only in other sessions' `evals/fault-injection.ts` and `apps/cli/src/resume.test.ts`). Crash path formats the error to stderr, sets exit code 1, then exits through the same `terminateTui` path as signals. |
| T12 | Test coverage for `check-font` (only checker without a test, 04 §5 pattern) | subagent | `scripts/check-font.ts`, `scripts/check-font.test.ts` (new) | DONE verified by coordinator (`check-font.test.ts` 3/3; real gate exit 0 with identical output). `checkFont` exported, CLI under `import.meta.main`. |
| T13 | SQLite legacy column-upgrade path test (04: `store/database.ts:91-116` upgrade untested) | subagent | `packages/connect/src/store/database.ts` (testability only), `database.test.ts` (new) | DONE verified by coordinator (`connect` 52/52; diff is a 3-line ordering fix). Test exposed a real defect: constructor ran `MIGRATIONS` (indexes on new columns) before `ensureColumns`, so legacy DBs threw `no such column: session_id` instead of upgrading. Fix runs `ensureColumns` first and skips not-yet-created tables. Red-before/green-after measured by worker; coordinator reran suites green. |
| T14 | Two distinct new eval tasks beyond the read-twice smoke set (04 gap 5) | subagent | `evals/tasks/**` | DONE verified by coordinator (`bun run eval:smoke` 6/6 incl. new `write-and-verify` and `shell-echo`; tasks tests 3/3). Coordinator follow-up: updated the stale four-id pin in clean `evals/runner.test.ts` to six ids (runner+tasks now 11/11). |
| T15 | Real PTY restoration in `verify-pty-exit` probe (05a gap 4: probe skips real restoration) | subagent | `scripts/verify-pty-exit.ts` | DONE verified by coordinator (coordinator rerun: `PASS real PTY TUI restoration on double Ctrl+C (Bun.spawn terminal)`, summary 6 PASS 0 FAIL 1 SKIP exit 0; only `verify-pty-exit.ts` changed +199/-5). Remaining SKIP is pre-existing SIGHUP on Windows (ENOSYS), honest. Worker design notes: signal kills hard-kill on this host so graceful exit goes through PTY input; marker write needs callback+linger+poll or ConPTY drops it (~2/6 trials measured). Child stub mirrors the `TuiSession` seam in `bootstrap.tsx` — update it there if the seam moves. |
| T16 | Docs-vs-code corrections pack: architecture README landed claims, local-adapters containment claim, evals README smoke claim, connect README verify-connect claim (00 §5, 04 docs rows) | subagent | `docs/canonical/architecture/README.md`, `docs/canonical/**/02-local-adapters.md`, `evals/README.md`, `packages/connect/README.md` | DONE verified by coordinator (diff exactly the 4 owned files, 14+/11-; spot-checked evidence lines in core fs refusal and scriptedProvider). Coordinator also stripped the deleted-script path token from this board and session status files; `bun test scripts/docs.test.ts` now 3/3 green. |
| T17 | Refresh perf baseline `perf/baselines/cli.json` from a measured harness run (04 gap 4, E2) | subagent | `perf/baselines/cli.json`, `perf/README.md` | DONE verified by coordinator (baseline rerun by coordinator: `--metric client-idle-rss` exit 0, `--metric render-rate` exit 1 with `8043... exceeds budget 30` by design — fake-dispatch rate, gate stays parked and documented; diff only the two perf files; median of 5 harness runs, all 200 ok turns). |
| T18 | TUI terminal narrow-width screen rendering coverage (05a layout traps) | subagent (queued) | `apps/cli/src/tui/terminal/screen.ts`, new `screen.test.ts` | DONE verified by coordinator (`tui/terminal` 45/45 incl. 13 new narrow-width tests; diff only `screen.ts` +14/-3 and its test). Tests exposed a real bug: an escape sequence split across `write()` calls leaked literal parameter text (`31mRED`). Fix buffers unterminated trailing CSI/OSC/lone ESC/high surrogate to the next write. Known remainder: combining/ZWJ sequences wrap early per-codepoint (never exceed width, no content loss). |
| T19 | Doctor output redaction and failure-path tests (doctor is 15 KB with a 2 KB test) | subagent (queued) | `apps/cli/src/doctor.ts` (fix only if a leak is exposed), `doctor.test.ts` | DONE verified by coordinator (`doctor.test.ts` 5/5; diff only the test file, +106; `doctor.ts` unchanged — no leak exists today). Redaction test proves a fresh fixture credential parses clean, then asserts none of nine sentinels (token segments, refresh, id token, account, api key, subject) appear in formatted or serialized report. Worker mutation-checked the test (embedded auth object made it fail, then reverted). |
| T20 | CLI skills loader malformed-input coverage (loader exists, test file thin) | subagent (queued) | `apps/cli/src/skills.ts`, `skills.test.ts` | DONE verified by coordinator (`skills.test.ts` 10/10; diff only the test file +120; `skills.ts` unchanged, no loader bug exposed). Pins empty dir, file-as-path, non-.md entries, five malformed-skill skips with sibling continuing, duplicate id/name order, selection trim/dedup semantics. Recorded gap: duplicate ids reach the prompt builder unchanged on the CLI path (pinned as current behavior for deliberate revisit). |
