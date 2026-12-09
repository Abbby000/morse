# Next ten features — picked 2026-12-09 after batch 5

Successor list to the five batches run by session `ses_da57b5f0fffect22k8eyS58PEj`
(T1–T40, all DONE except T34 BLOCKED on the protocol owner's method-name decision).
Each feature below is sized for one owner with disjoint files, a focused test, and a
board claim before editing. Sequencing notes name the zones that other sessions
currently own; recheck `git status` and the board at pickup, as always.

## 1. Enforce T36 scopes in the server host (P6)

Parse bearer-token scopes at the server boundary, call `authorize` from
`packages/protocol/src/auth.ts` before session dispatch, and map a denial to the
session error response shape. Authentication failure stays separate.
Files: `apps/server/src/**` (auth and router), server tests.
Acceptance: denied method returns the typed denial over HTTP; allowed methods pass;
no-scope token denies everything except what the table allows for its scopes.

## 2. Define link methods in the protocol package, then wire them (P3 unblock)

Protocol owner first: add exact `link.*` names to `SESSION_METHODS` in
`packages/protocol/src/session.ts` covering grant, revoke, tap delivery, borrow
query, and delegate spawn, with param shapes and typed error kinds for
over-grant, unknown or revoked link, and wrong-mode use. Decide the tap stream
shape before handler work. Then wire the handler cases in core protocols and add
wire conformance cases.
Files: `packages/protocol/src/session.ts` (+ tests), then
`packages/core/src/protocols/session-handler.ts`, `evals/surface-conformance.test.ts`.
Acceptance: candidate names pass `isSessionMethod` and envelope validation;
over-grant refuses at the wire.

## 3. Journal persistence for the event stream (P1 remainder)

Stream events persist through the journal so a server or kernel restart replays
from disk, not memory. Build on the T32 adoption seam in `packages/core/src/events/**`.
Files: `packages/core/src/events/**`, server session wiring when the host seam exists.
Acceptance: kill-and-restart test replays identical seq order from disk.

## 4. Server host supplies the T31 checkpoint hook end to end (A4 remainder)

T31 wired `checkpointBeforeMutate` only when `deps.sessionStore` exists. Audit the
server composition: if its agents run without a session store, mutating tools take
no checkpoint there. Wire the server session store into its deps or record the
deliberate no-checkpoint decision in the server README.
Files: `apps/server/src/**`, server tests, `apps/server/README.md` if a decision lands.
Acceptance: a mutating tool through the server host checkpoints first, proven by test.

## 5. Unpark the perf gate with the terminal measurement (E2)

T37 added true terminal render measurement to the bench harness. Record a terminal
baseline (`perf/baselines/terminal.json`) from repeated measured runs, then wire
`perf-budgets` into `check-static` scoped to the terminal metric only, with the
fake-dispatch metrics still documented as regression signals.
Files: `scripts/bench-harness.ts` (only if a terminal run mode is missing),
`perf/baselines/terminal.json`, `perf/README.md`, `scripts/check-static.ts`.
Acceptance: checker passes on the committed terminal baseline and fails when the
baseline file is corrupted (proven in a scratch copy, not committed).

## 6. TUI run path on the session client (C1 remainder)

Swap the reducer input from `AgentEvent` to protocol `SessionEvent` behind the
existing `TuiSession` seam (`bootstrap.tsx` already requires `session`), keeping
the in-process agent only as the embed host behind the kernel link. Slice one:
rendering consumes client events; approvals stay on the T35 responder seam.
Files: `apps/cli/src/tui/types.ts`, `apps/cli/src/tui/state/**`,
`apps/cli/src/tui/shell/use-run.ts`, `use-effects.ts`.
Acceptance: driven TUI tests pass on client events; no `@morse/core` agent imports
remain in the client path (grep proof recorded).

## 7. Async scheduler persistence and loop integration (A5 remainder)

Scheduler, steer mailbox, backpressure, and disjoint-write admission exist.
Persist pending async tool state so a restart resumes or reports honestly, and
dispatch async-capable tools through the scheduler from the agent loop.
Files: `packages/core/src/agent/async/**`, dispatch glue in the agent loop tests.
Acceptance: restart test resumes a pending async tool or surfaces its loss as a
typed result; sync tools unchanged.

## 8. Ledger persistence wired to `ledger.get` (A3 remainder)

Record claims, evidence, and resolutions into the session store as the loop emits
them, and serve `ledger.get` from the recorded ledger instead of only in-memory
providers. Replay folds journal and ledger together.
Files: `packages/core/src/verify/**`, agent loop emission points, server provider.
Acceptance: a recorded session's ledger survives restart and `ledger.get` returns
it; replay diff matches the live ledger.

## 9. Pack loader and ontology spans from host files (A7)

Load ontology packs from host-provided files with `extends` resolution, and ingest
host text as world-model spans through the existing sanitizer. Packs stay data-only.
Files: `packages/core/src/ontology/**` (loader module + tests), host loader wiring
in the CLI composition only.
Acceptance: a two-pack extends chain loads in tests; ingested span text reaches
projection with trust labels intact; malformed pack fails with a typed error.

## 10. Manifest dependency completeness for client and SDK packages (T29 residue)

`packages/sdk` imports `@morse/adapters-local` and the local adapter imports
`@morse/client`, neither listed in the owning `package.json`. List both, regenerate
the api snapshot and generated docs through their generators, and let boundaries
prove the graph.
Files: `packages/sdk/package.json`, `packages/adapters/local/package.json`,
generated files via `bun run docs:generate` (never hand-edited).
Acceptance: `bun run boundaries`, `bun run api`, and `bun run modules` all pass;
no other manifest changes ride along.

## Pickup protocol (unchanged)

Claim on `.agents/work/STATUS-temp-implementation.md` before editing.
One owner per file. Shared manifests serialized. Workers write their own status
files and never the board. The coordinator verifies with its own command runs
before flipping rows. Spawn at most six subagents at once.
