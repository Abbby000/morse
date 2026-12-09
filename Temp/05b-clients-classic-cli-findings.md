# CLI client / client framework - verified gap findings

Source of intent: `docs/canonical/architecture/05-clients/` plus `02-protocol-surfaces/07-client-budgets.md`.
Status from code, tests, and gate wiring only.

| Feature                                                              | Actual status                      | Evidence                                                                                                                                                |
| -------------------------------------------------------------------- | ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Classic REPL loop (`/help`, `/reset`, `/resume`, `/exit`, recording) | done, thin tests                   | `apps/cli/src/classic/repl.ts`; only `repl.test.ts` (untracked, in flight) tests `interruptDecision`, not the loop                                      |
| Classic renderer (events, tool lines, summary, theme)                | done                               | `classic/render.ts`, `classic/format.ts`, `render.test.ts`, `format.test.ts`, `session.ts`                                                              |
| Record / replay / resume / checkpoint files                          | done                               | `classic/record.ts`, `resume.ts`, `session-file.ts` + tests                                                                                             |
| REPL second-Ctrl+C `process.exit(130)` bypass                        | in flight, not settled             | uncommitted `repl.ts` diff replaces exit with `exitRequested` + abort; new untracked `repl.test.ts`; caller closes reader/recorder in `main.ts:426-431` |
| Crash handler (`uncaughtException`/`unhandledRejection`)             | not started                        | no matches in `apps/cli`; acknowledged in `08-terminal-cleanup-remote-auth.md:11-16`                                                                    |
| Classic SIGTERM/SIGHUP cleanup                                       | not started                        | classic REPL listens only SIGINT (`repl.ts:36`); funnel exists only in `tui/shell/signals.ts`                                                           |
| Ctrl+C at idle prompt quits                                          | not started                        | `interruptDecision(false, ...)` returns `"interrupt"`; controller is null so nothing happens (`repl.ts:26-35`)                                          |
| Headless plain/JSON output                                           | done (unit), entry wiring untested | `headless.ts`, `headless.test.ts` (3 tests); wired `main.ts:373-424`                                                                                    |
| `--doctor`                                                           | done (unit), entry wiring untested | `doctor.ts`, `doctor.test.ts` (2 tests); `main.ts:114-121`, version hardcoded `"0.0.0"`                                                                 |
| Hot reload module swap (render/format)                               | done                               | `hot.ts`, `hot.test.ts` (4 tests)                                                                                                                       |
| Hot reload snapshot handoff                                          | done                               | `agents.ts:94-100` snapshot to rebuild to resume; `agents.test.ts:38-57`                                                                                |
| Thin protocol client / launcher / local socket                       | not started; dead seam             | `launcher.ts` used only by `launcher.test.ts`; `tui/state/client.ts` holds types only; no socket/net in `apps/cli`                                      |
| Conformance suite                                                    | partial                            | `evals/surface-harness.ts`, `evals/surface-conformance.test.ts`; `cli`/`terminal` resolve to the fake, web/desktop throw                                |
| Perf budgets (idle/peak/render)                                      | partial, unenforced                | `scripts/check-perf-budgets.ts` + tests; not in `scripts/check-static.ts` GATES, `lefthook.yml`, or CI                                                  |
| Web client                                                           | not started                        | no `apps/web` or web package; only `apps/cli`, `apps/server`                                                                                            |
| Desktop client                                                       | not started                        | no desktop app/package                                                                                                                                  |
| Transport security, client side                                      | not started                        | server bearer auth is real (`apps/server/src/index.test.ts`); no client connects to it                                                                  |

## Remaining gaps, most important

- Conformance is not a suite the CLI runs. `--surface` is never parsed (`surface-harness.ts:40` is a comment only); `bun test evals/surface-conformance.test.ts --surface terminal` ran 42 tests across 7 files because bun treated `terminal` as a filter, versus 10 tests/1 file without it. The real CLI imports neither the harness nor `protocols`. `06-client-conformance-testing.md:41` ("Suite green for `cli` today") is true only of the fake.
- Perf budgets are not a gate. No metrics JSON exists, `renderRate` is a placeholder (`bench-harness.ts:55`, `benchmark-baseline.md:13`), and the checker treats render rate as a ceiling (`check-perf-budgets.ts:42-46`: fails if > 30) even though the doc frames ~30/s as a target. Missing metrics default to 0 and pass (`:189-208`).
- Classic REPL has no crash handler and no SIGTERM/SIGHUP path; Ctrl+C at an idle prompt cannot quit.
- Exit-130 fix is uncommitted and untested end to end; no fake-TTY test drives classic REPL exit.
- No thin client transport: launcher/socket is an unused abstraction; CLI runs the agent in-process (`main.ts:237-277`, `:371`).

## Docs vs code mismatches

- `01-cli-client.md:14-16`: "Launcher starts or attaches to the kernel process, then opens the local socket" - no socket exists; launcher is test-only.
- `01-cli-client.md:21-22`: SIGTERM/SIGHUP funnel is TUI-only, not CLI-wide.
- `01-cli-client.md:37-38`: "Driven-frame tests ... signal cleanup" - classic has no driven-frame or signal tests; TUI has `tui/shell/signals.test.ts`.
- `07-client-budgets.md:18-21`: "checker runs as a named gate" - it is not in any gate list.
- `06-client-conformance-testing.md:10-13,41-42`: `--surface` selector is not implemented in invocation; web/desktop stubs do exist.
- `apps/cli/README.md:18-24`: points at `src/repl.ts`, `src/render.ts`, `src/record.ts`, `src/resume.ts`, `src/session-file.ts`, `src/connect.ts`; the first five live under `src/classic/`, and `src/connect.ts` does not exist.
- `02-web-client.md` / `03-desktop-client.md` are honest ("target design", "no web surface exists yet"), matching reality.
- `05-clients/README.md:3` "CLI exists" is fair, but the shared contract items (resume by sequence, steer, budget discipline) have no CLI code behind them.

## Confidence notes

- High for absence claims (glob/grep over repo) and gate wiring (read `check-static.ts`, `lefthook.yml`, `ci.yml`).
- Medium for the in-flight REPL: another session owns `repl.ts`/`repl.test.ts`; working copy only.
- Medium on render-rate intent: the inverted comparison may be deliberate ("rate as cost"), but the doc calls it a target.
- Did not run the full test suite; the conformance command behavior was executed directly.
