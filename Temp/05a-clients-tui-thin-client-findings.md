# CLI TUI thin client - verified gap findings

Source of intent: `docs/canonical/architecture/05-clients/01-cli-client.md`, `02-protocol-surfaces/06-thin-tui-client.md`, `07-client-budgets.md`, `08-terminal-cleanup-remote-auth.md`, `05-clients/05-client-rendering-state.md`.
Status from code and tests only.

| Feature                                                      | Actual status                     | Evidence                                                                                                                                                                                                                                                                             |
| ------------------------------------------------------------ | --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| TUI talks to kernel over local socket/protocol               | not started                       | `apps/cli/src/tui/shell/bootstrap.tsx:20` requires `agent: Agent`; `main.ts:340-342` builds the agent in-process and passes `reloadable.agent` to `startTui`; `shell/use-run.ts:39` calls `options.agent.run(...)` directly. No socket client anywhere in `apps/cli/src`.            |
| Thin-client invariant (no agent imports in client path)      | not started (violated)            | `types.ts:1-7,268` and `state/state.ts:1` import `AgentEvent`/`ToolResult` from `@morse/core`; `use-effects.ts:61,79` call `agent.reset()/resume()`; `test-harness/verify-tui.tsx:6,217-236` fakes an `Agent`. Only `state/client.ts` (14-line `{options, theme}` wrapper) is clean. |
| Reducer folds protocol `SessionEvent`                        | not started                       | `state/state.ts:173` `reduce(state, event: AgentEvent)`. Session protocol types (`packages/core/src/protocols/session.ts:54-61`) are never imported by the TUI.                                                                                                                      |
| First frame before connect                                   | not started / nominal only        | There is no connect step to precede. The only test, `state/client.test.tsx:14-21`, renders with `{} as InkTuiOptions` and asserts `out.length > 0`; it names a socket that does not exist.                                                                                           |
| Bounded transcript                                           | done (settled) / partial (live)   | `state/state.ts:535` `MAX_SETTLED_ITEMS = 1000`, applied at `:469,:540,:573`; long-replay tests in `state/state-flow.test.ts:125-181`. `live` is uncapped during a run, and one streaming item's text is unbounded.                                                                  |
| Type-ahead queue while locked                                | done (reducer) / partial (wiring) | `input/index.ts:50-88` (`beginRun`/`finishRun` FIFO), `:223-232` enqueue; `input/type-ahead.test.ts` covers FIFO and submit effect. No driven test that the emitted `submit` effect actually starts the next run (`shell/use-effects.ts:63-65`).                                     |
| Slash-command catalog                                        | done                              | `input/commands.ts`, `input/slash.ts`, `command-help.ts`, tests `commands.test.ts`, `slash.test.ts`, driven tests `tui.test.tsx:552+`.                                                                                                                                               |
| Approval view keyed by request id                            | done                              | `approval.ts:22-52` pending `Map<id,...>`; `types.ts:178-183`; `shell/shell-view.tsx:55-61,183-185`; driven test `tui.test.tsx:499-523`.                                                                                                                                             |
| Shared remembered patterns with classic approver             | done                              | Same `allowedPatterns` set passed to `createApprover` and TUI: `main.ts:321,329-333,352`; TUI resolution adds patterns at `approval.ts:39-47`; test `approval.test.ts:14-32`, driven `tui.test.tsx:525-550`.                                                                         |
| Signal cleanup (SIGTERM/SIGHUP to one callback, Ink restore) | partial                           | `shell/signals.ts:1-36`; installed `shell-view.tsx:91-94`; tests `signals.test.ts:26-68`. No TUI SIGINT process handler, no `uncaughtException`/`unhandledRejection` handler anywhere in `apps/cli/src` (grep).                                                                      |
| REPL second-Ctrl+C exit-130 bypass                           | in flight, not settled            | Uncommitted `apps/cli/src/classic/repl.ts` diff replaces `process.exit(130)` with `exitRequested` + return; new untracked `classic/repl.test.ts` tests `interruptDecision`. HEAD still has the bypass.                                                                               |
| Headless one-shot plain/JSON over same kernel link           | partial                           | `headless.ts` emitter + `headless.test.ts` exist, but the run is the same in-process agent (`main.ts:371-408`); no kernel link. No end-to-end JSON test beyond arg parsing (`args.test.ts:221-225`).                                                                                 |
| `--doctor` reuses kernel link                                | not started                       | `main.ts:114-121` calls `runDoctor` standalone; `doctor.ts` checks auth/models/font directly.                                                                                                                                                                                        |
| Hot reload hands history by snapshot                         | done (agent wrapper)              | `agents.ts:89-146` `snapshot()`/`resume()`; tested `agents.test.ts:38-57`; watch/connect paths call `reloadable.reload()` (`main.ts:269-275,357`). Not a client-side snapshot handoff because there is no client/kernel split.                                                       |
| Reconnect/replay by sequence in client                       | not started                       | `packages/core/src/protocols/local-backend.ts:12-29` is an in-memory `Map`; `protocols/README.md:7` says "No transport lives here." No resume handling in `apps/cli/src/tui`.                                                                                                        |
| Launcher starts kernel + client                              | exists but unwired                | `apps/cli/src/launcher.ts:21-40` only referenced by `launcher.test.ts`; `main.ts` never imports it.                                                                                                                                                                                  |
| Perf budgets enforced                                        | partial                           | `scripts/check-perf-budgets.ts:21-25` constants; requires a metrics JSON that does not exist; not invoked from `package.json` or `scripts/check-static.ts`; `.agents/work/benchmark-baseline.md` absent.                                                                             |

## Genuinely remaining gaps (ordered)

1. The kernel link itself: no socket transport, no protocol client, no kernel hosting the agent loop. `packages/core/src/kernel/process.ts:11-29` is a session-id `Set`, and `local-backend.ts` is a `Map`; `launcher.ts` is unused. This gates everything below.
2. Swap the TUI's `Agent` dependency for a protocol client: `InkTuiOptions.agent` (`bootstrap.tsx:19-32`), `use-run.ts`, `use-effects.ts`, and the `AgentEvent` reducer (`state.ts:173`) all need to become `SessionEvent`-based.
3. Bound the live tail/event buffer (only `settled` is capped).
4. Signal/crash cleanup: TUI SIGINT handler, `uncaughtException`/`unhandledRejection`, SIGHUP for the classic REPL, and a real PTY restore test (the probe skips real restoration).
5. End-to-end type-ahead test through the driven harness.
6. Record the B-08 baseline as a metrics file, wire the perf gate, add a decision record.

## Thin-client invariant violations

- Direct in-process agent calls in the client path: `shell/use-run.ts:39`, `shell/use-effects.ts:61,79`.
- Agent-domain imports in TUI code: `types.ts:1-7`, `state/state.ts:1`, `shell/bootstrap.tsx:1`, `test-harness/verify-tui.tsx:6`.
- The "client" is only `state/client.ts:4-14`; nothing uses it outside its test.
- No runtime-confinement check script with a `--client` mode exists (the B-12 proof command references a missing script).

## Docs vs code mismatches

- `docs/canonical/architecture/README.md:55-60` says "launcher, kernel process, and socket landed; the thin client and budget enforcement still need landing." No socket transport exists, the launcher is unwired, and budget enforcement is not gated. Only the thin-client sentence is accurate.
- `.agents/work/state.md:38` records B-12 as green via `client.test.tsx` (2 pass); those tests are nominal (`client.test.tsx:9-21`) and do not touch the TUI path.
- `state/client.test.tsx:9` "the client imports no agent symbols" only reads `client.ts`; the surrounding TUI imports plenty.
- `01-cli-client.md:14-27` describes the target shape (socket launcher, first frame, bounded transcript, hardened signals) as the CLI's technical shape; most interaction pieces exist but the kernel link and some cleanup do not.
- `08-terminal-cleanup-remote-auth.md:9-16` accurately lists the B-14 gaps, except its REPL exit-130 item is being fixed in the uncommitted working tree.
- `07-client-budgets.md` implies measured baselines; budgets are constants and no baseline/metrics file exists.
- `01-cli-client.md:32` cites `scripts/check-perf-budgets.ts`, which exists but is not in the static gate.

## Confidence notes

- High: in-process TUI, `AgentEvent` reducer, bounded `settled`, queue, approval-by-id, shared pattern set, signal handlers. Read directly in source; no skipped/todo tests found under `apps/cli/src`.
- Medium: perf-gate wiring and kernel-process intent; inferred from `package.json`, `check-static.ts`, and kernel/process sources.
- The TUI tree is clean at HEAD; current dirty work is unrelated except `classic/repl.ts` + new `repl.test.ts` (B-14 fix, in flight). Other dirty files (`connect/model-adapter`, `evals/fault-injection`, `core/ontology`, `core/verify`) belong to concurrent sessions.
