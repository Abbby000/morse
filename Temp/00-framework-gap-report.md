# Framework gap report - what is actually left to build

Date: 2026-12-07
Repo: `C:\Users\martian_\Documents\morse_code`
HEAD at write time: `f22d268` on `main` (the tree is being edited concurrently; see Provenance).
Method: six read-only audits, one per architecture part plus two for the CLI/TUI client.
Each audit re-derived status from source, tests, and wiring. Doc status lines were treated as
claims, not facts. Full per-part evidence lives in the sibling files in this folder.

## 1. Executive summary

The framework is much further along than the docs' status lines say in some areas, and much
further behind in one area that everything else depends on.

- **Solid and real:** the agent loop with limits/abort handling, tool dispatch (schema, capability
  gate, output cap helper, approvals), typed errors, sandbox path containment, kernel state
  machine, Codex and local adapters, world model/projection/sanitizer, ontology packs as data,
  the claim/evidence ledger core, latency attribution, CLI classic renderer, and most TUI
  interaction pieces (approval by request id, slash commands, type-ahead reducer, bounded
  settled transcript).
- **The central missing piece: the kernel link.** There is no socket transport, no
  implementation of the 12-method session protocol, and the kernel process does not run turns.
  The TUI still calls the in-process `Agent`. This single gap blocks the thin client, session
  links, async tool scheduling, subagents, client budgets, and replay.
- **The second theme: code exists but no host wires it.** The policy enforcement point,
  acceptance/completion gating, output caps, the constraint engine, scoped approvals, and the
  ledger report/replay all exist as libraries or optional APIs with no production caller.
- **The third theme: assurance is declared but not enforced.** Several checkers are not in the
  static gate or CI; perf budgets have no metrics file; evals repeat nothing and cover four
  smoke tasks; the client conformance suite exercises a fake surface, not the CLI.

## 2. Scorecard by framework part

| Part                  | Verdict                                                                  | One-line reason                                                                                                                           |
| --------------------- | ------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------- |
| 01 Execution core     | Strong base, partially closed loop                                       | Loop/tools/limits done; no host supplies a policy gate or acceptance criteria; async tools and subagents are types only.                  |
| 02 Protocol surfaces  | Mostly not started in the runtime sense                                  | Kernel state machine done; kernel process, socket transport, session protocol implementation, and thin TUI are absent.                    |
| 03 Memory/ontology    | More built than documented, mostly unwired                               | Packs, constraints, sanitizer, ledger, replay diff, latency exist; no pack loader, no PEP host, no ledger persistence, no span ingestion. |
| 04 Adapters/assurance | Adapters done, assurance partial                                         | Codex/local adapters are complete; output caps, evals, perf budgets, and several gates are not enforced.                                  |
| 05 Clients            | CLI classic real; TUI interaction real; client framework contract absent | TUI runs in-process; no conformance suite for the real CLI; no web/desktop; no client transport.                                          |

## 3. The CLI/TUI client framework (first client)

This is the user-facing priority, so it gets the detailed treatment.

### 3.1 What is genuinely done

- Classic REPL loop, renderer, record/replay/resume/session files, and hot module swap
  (`apps/cli/src/classic/*`, `hot.ts`).
- Headless plain/JSON emitter and `--doctor` with unit tests (`headless.ts`, `doctor.ts`).
- Hot reload snapshot handoff between agent instances (`agents.ts:89-146`, tested).
- TUI approval view keyed by request id (`tui/approval.ts:22-52`, driven test `tui.test.tsx:499-523`).
- Remembered approval patterns shared with the classic approver (`main.ts:321,329-333,352`).
- Slash-command catalog and help (`tui/input/commands.ts`, `slash.ts`, driven tests).
- Type-ahead FIFO queue in the reducer (`tui/input/index.ts:50-88,223-232`, tested).
- Bounded settled transcript (`MAX_SETTLED_ITEMS = 1000`, `tui/state/state.ts:535`).
- SIGTERM/SIGHUP funnel for the TUI (`tui/shell/signals.ts:21-36`, tested).

### 3.2 What is actually missing

1. **The kernel link.** `launcher.ts` is referenced only by its test. `kernel/process.ts:11-28`
   never calls the injected `runTurn`. `protocols/local-backend.ts:12-29` is an in-memory `Map`.
   No `Bun.listen`, `node:net`, or unix socket exists anywhere; the only server is HTTP.
2. **A thin TUI.** `bootstrap.tsx:19-22` takes an `Agent`; `use-run.ts:39` calls
   `agent.run(...)`; `use-effects.ts:61,79` call `agent.reset()/resume()`; the reducer takes
   `AgentEvent` (`state/state.ts:173`). `state/client.ts` is a 14-line options/theme wrapper used
   only by its test. The "no agent imports" test only checks that wrapper.
3. **First frame before connect.** There is no connect step, so the rule cannot hold; the only
   test renders with `{} as InkTuiOptions` and asserts output is non-empty.
4. **Sequence resume/replay in the client.** `AgentEvent` has no seq/sessionId
   (`agent/types.ts:140-165`), and server SSE has no `Last-Event-ID` handling
   (`apps/server/src/http.ts:70-116`).
5. **Live transcript bounds.** Only settled items are capped; the live tail and one streaming
   item's text are unbounded.
6. **Signal/crash cleanup.** No `uncaughtException`/`unhandledRejection` handler in the repo;
   classic REPL has no SIGTERM/SIGHUP path; TUI has no SIGINT process handler; the real PTY
   restoration probe is skipped (`verify-pty-exit.ts (removed):223-227`). The REPL exit-130 bypass
   is being fixed in the uncommitted working tree.
7. **Client budgets.** `scripts/check-perf-budgets.ts` needs a metrics JSON that does not exist,
   is not in `check-static.ts`, `lefthook.yml`, or CI, and the render-rate check is inverted
   (fails if rate is above 30 while the doc frames ~30/s as a target). No 200-turn test.
8. **Conformance.** `evals/surface-conformance.test.ts` runs against the fake surface; the
   `--surface` flag is not parsed (`surface-harness.ts:40`), and the real CLI imports neither the
   harness nor the protocol. Web/desktop stubs throw by design.
9. **Web and desktop clients.** Absent, honestly documented as target designs.

### 3.3 The thin-client invariant, concretely violated

- In-process agent calls: `tui/shell/use-run.ts:39`, `tui/shell/use-effects.ts:61,79`.
- Agent-domain imports: `tui/types.ts:1-7`, `tui/state/state.ts:1`, `tui/shell/bootstrap.tsx:1`,
  `tui/test-harness/verify-tui.tsx:6`.
- The proof command referenced for B-12 (a `--client` mode of the runtime-confinement
  check script) does not exist.

## 4. Cross-cutting blockers, in dependency order

These are the same root causes seen from multiple audits; fixing them unblocks several parts.

1. **Kernel process + session transport.** Implement the 12 session methods, NDJSON socket
   serving, event sequencing, reattach/replay, and turn execution in `createKernelProcess`.
   Unblocks: thin TUI, session links, async tools, subagents, client budgets, replay.
2. **Host composition of the policy gate.** Pass a `pep` from CLI/server; today no app does, and
   a test asserts tools run ungated without one. Unblocks: constraint engine, ontology packs in
   the dispatch path, the "closed by construction" claim.
3. **Ledger persistence and provenance.** Emit claims/evidence/resolutions into the session
   stream with provenance from the loop. Unblocks: completion gating, report, session replay.
4. **Acceptance criteria in hosts.** Supply criteria and surface `RunResult.verification`; today
   it has zero consumers, so unverified runs still end `end_turn`.
5. **Tool output caps at dispatch.** Call `capToolOutput` and ship the expand tool; today it is a
   tested library with no call site.
6. **Async tool scheduler and steering runtime.** Types exist; no scheduler, handles,
   idempotency store, or steer mailbox. Then subagent spawn can ride on it.
7. **Pack loader and `extends` resolution.** Packs are static constants; no host references them.
8. **Compaction retention contract.** Protect goal, acceptance criteria, plan, entities, and open
   claims; tag summary usage with a purpose.
9. **Client cleanup hardening.** Crash handlers, SIGHUP for classic, TUI SIGINT, real PTY test.
10. **Assurance enforcement.** Wire the missing gates and record real perf/eval baselines.

## 5. Docs vs code: the largest mismatches

- `docs/canonical/architecture/README.md:58-60` says the launcher, kernel process, and socket
  "landed". They are modules with no production caller; `createKernelProcess` and
  `createLocalBackend` are recorded as dead in `scripts/knip-baseline.json`.
- `.agents/work/state.md` records B-12 as implemented and green. No B-12 commit exists, and the
  TUI is not a thin client.
- `02-protocol-surfaces/04-kernel-process.md` and `05-local-socket-backend.md` promise tests
  (session run, client drop, reattach, exact replay) that the actual tests do not perform.
- `06-thin-tui-client.md` promises protocol-only rendering and no agent imports; the TUI imports
  and calls the agent.
- `07-client-budgets.md` says the budget checker is a gate; it is in no gate list.
- `01-execution-core/03-policy-enforcement.md` says execution cannot exist without an allowing
  decision; the gate is skipped when no `pep` is supplied.
- `05-claim-evidence-ledger.md` and `08-replay-verification.md` understate what exists
  (`report.ts`, `replay.ts` are implemented) while overstating what is connected.
- `04-adapters-assurance/06-trust-gates-hygiene.md` claims 13 green/4 blocked and a test per
  checker; actual is 14/3 and `check-modules` has no test.
- `apps/cli/README.md` points at `src/repl.ts`, `src/render.ts`, etc.; they live under
  `src/classic/`, and `src/connect.ts` does not exist.
- The Part 3 README says only the world model and start of packs exist; packs, constraints,
  sanitizer, ledger, report, replay, and latency are already in code.

## 6. What is NOT a gap (avoid rebuilding it)

- Agent loop turn/limit/abort behavior; typed errors; tool schema/approval/capability gate.
- Kernel state machine (distinct from the kernel process).
- Sandbox path containment in core (the adapter also has a runner refusal).
- Codex auth/SSE/catalog and local fs/runner/session-store.
- World model, projection, sanitizer, ontology pack data.
- Ledger resolution logic, ledger replay diff, latency attribution.
- TUI approval-by-id, shared approval patterns, slash commands, type-ahead reducer.
- Classic renderer, record/resume, hot reload.
- Server HTTP surface with bearer auth, SSE, checkpoints.

## 7. Provenance and caveats

- The working tree is shared with concurrent agents. During this investigation HEAD moved from
  `6f2d9f5` to `f22d268`, and 23 paths were dirty at the last check. Items touching modified or
  untracked files are marked "in flight" in the detail files and may already be different.
- Dirty paths seen: `apps/cli/src/classic/repl.ts`, `packages/connect/src/model-adapter/*`,
  `packages/core/src/verify/*`, `evals/fault-injection.*`, `packages/core/src/ontology/packs/gate.*`
  (untracked), plus audit logs under `.agents/work/`.
- Statuses are from reading code and tests; only some suites were executed (adapters/assurance
  audit ran `packages/connect`, `packages/adapters`, `evals`, and `scripts` tests, plus the smoke
  eval). "Done" means code plus test presence was observed, not that the suite is green.
- No `TODO`/`FIXME`/"not implemented" markers and no skipped/todo tests were found in the repo.
  Missing work is expressed as absent runtime, unwired exports, and blocked eval cases.

## 8. Detail files in this folder

- `01-execution-core-findings.md`
- `03-memory-ontology-findings.md`
- `04-adapters-assurance-findings.md`
- `05a-clients-tui-thin-client-findings.md`
- `05b-clients-classic-cli-findings.md`
- `02-protocol-surfaces-findings.md`
