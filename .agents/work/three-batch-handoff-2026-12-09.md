# Three-batch handoff — session ses_da57b5f0fffect22k8eyS58PEj, 2026-12-09

Twenty-five tasks were picked from `Temp/` findings in three batches (5 + 5 + 10).
Each batch ran one coordinator task plus one task per subagent, in parallel.
Every row is claimed, evidenced, and flipped on the shared board
`.agents/work/STATUS-temp-implementation.md`.
Every worker kept its own status file `.agents/work/status-ses_da57-T<n>.md` (T1–T20 present).
Nothing from these batches is committed yet.

## Protocol that worked

1. Read the board and live `git status` before picking. Avoid every zone another session has claimed.
2. Claim rows on the board before anyone edits. One owner per file. Shared manifests stay serialized.
3. Spawn at most six implementation subagents at once. Queue the rest.
4. Each worker writes only its own status file plus its owned files.
5. The coordinator verifies each report with its own command run, then flips the board row.
6. A worker that finds a real bug outside its owned set reports it. The coordinator fixes it as a named follow-up.

## Batch 1 (T1–T5)

| Task                     | Outcome                                                                            | Key evidence                    |
| ------------------------ | ---------------------------------------------------------------------------------- | ------------------------------- |
| T1 outputStore wiring    | One store hoisted beside the world model in `main.ts`; expand refs survive reloads | `agents.test.ts` 6/6            |
| T2 connect encoder tests | Anthropic, Gemini, OpenAI encoders under direct test                               | Protocols 22/22 after T2 fix    |
| T3 check-modules tests   | Checker exported `checkModules(root)`, CLI under `import.meta.main`                | Tests 5/5, `bun run modules` ok |
| T4 TUI SIGINT            | SIGINT joins the termination funnel                                                | Shell tests 10/10 at the time   |
| T5 real CLI conformance  | Headless `--surface` handshake on stdio, exit 0 accept / 1 refuse                  | Surface suites 14/14            |

Coordinator follow-up inside T2: streamed OpenAI tool calls were keyed by delta entry
position, so a later-frame second call overwrote the first. Fixed to key by each
entry's own `index` field in `packages/connect/src/protocols/openai.ts`, mirroring the
anthropic decoder. The new cross-frame test failed before and passes after.

## Batch 2 (T6–T10)

| Task                       | Outcome                                                                      | Key evidence                            |
| -------------------------- | ---------------------------------------------------------------------------- | --------------------------------------- |
| T6 headless verification   | JSON output carries `verification`; plain mode prints it on stderr           | `headless.test.ts` 5/5                  |
| T7 200-turn reducer soak   | Live tail was unbounded (1100 live items). `MAX_LIVE_ITEMS` bound added      | `tui/state` 50/50                       |
| T8 lazy capability catalog | New `catalog.ts`: registration loads nothing, ceiling filter hides ungranted | `capabilities` 8/8                      |
| T9 type-ahead driven test  | Queued prompt proven to start the next run. Wiring was already correct       | `tui/shell` 29/29 at the time           |
| T10 CLI README paths       | Six stale paths corrected in `apps/cli/README.md` only                       | Extraction lever: 91 checked, 0 missing |

Coordinator fix during batch 2 verification: batch-1 surface work deep-imported
`@morse/core/protocols` in `main.ts`, failing the boundaries gate. Core root now
exports `negotiate` and `SessionProfile`; `main.ts` imports from `@morse/core`.
`bun run boundaries` and `bun run api` pass after the fix.

## Batch 3 (T11–T20)

| Task                    | Outcome                                                                          | Key evidence                                     |
| ----------------------- | -------------------------------------------------------------------------------- | ------------------------------------------------ |
| T11 crash handlers      | `uncaughtException` / `unhandledRejection` exit through the restore path, code 1 | `tui/shell` 32/32                                |
| T12 check-font tests    | Last untested checker covered; gate output unchanged                             | Tests 3/3, real gate exit 0                      |
| T13 SQLite upgrade test | Real bug fixed: migrations ran before column upgrades on legacy DBs              | Connect package 52/52                            |
| T14 new eval tasks      | `write-and-verify` and `shell-echo` added; smoke set is six                      | `eval:smoke` 6/6                                 |
| T15 PTY probe           | Real PTY trial replaces the skip; SIGHUP skip stays honest on Windows            | Probe 6 PASS, 0 FAIL, 1 SKIP                     |
| T16 docs corrections    | Four docs-vs-code claims corrected in four files                                 | Diff scoped to the four files                    |
| T17 perf baseline       | Fresh measured baseline, median of five harness runs; gate stays parked          | Idle metric exit 0, render-rate exit 1 by design |
| T18 narrow terminal     | Real bug fixed: split escape sequences leaked literal text                       | `tui/terminal` 45/45                             |
| T19 doctor tests        | Nine credential sentinels proven absent from doctor output                       | `doctor.test.ts` 5/5                             |
| T20 skills loader tests | Seven malformed-input cases pinned; loader unchanged                             | `skills.test.ts` 10/10                           |

Coordinator follow-ups inside batch 3: updated the stale four-id smoke pin in
`evals/runner.test.ts` to six ids, and stripped a deleted-script path token from the
board and session status files so the docs gate passes (`scripts/docs.test.ts` 3/3).

## Commit grouping advice

- `apps/cli/src/main.ts` carries hunks from T1, T5, T6, and the boundaries fix. Review or land it as one file.
- Suggested commits: (1) release skill plus numbering script, (2) T1 core export plus CLI wiring, (3) T5 surface block plus T6 headless verdict, (4) per-task commits for T2–T4 and T7–T20 with their tests.
- Stage only the paths named in each board row. The tree carries other sessions' edits throughout.

## Known state at handoff

- The only persistent type error is in `evals/fault-injection.ts` (another session's claimed zone), plus transient errors from in-flight concurrent edits.
- Full `bun run static` was red at last run on other sessions' files only. Targeted gates on this session's files pass: focused tests, `bun run check:scripts`, boundaries, api, hygiene on touched files.
- The perf gate is parked by design. Its render-rate budget fails against fake-surface dispatch rates.

## Remaining gaps recorded by workers

- Checkpointed adapter tools need a `ToolContext` hook in a currently claimed core file.
- Calls inside one terminal tool group remain unbounded in count (a group counts as one settled item).
- Combining marks and ZWJ sequences wrap early per codepoint in the terminal screen. Width is never exceeded and no content is lost.
- Duplicate skill ids currently reach the prompt builder unchanged on the CLI path. Pinned as-is by T20 for a deliberate decision.
- The connect store constructor does not close its sqlite handle if open throws for other reasons. The legacy trigger is fixed by T13; constructor cleanup is not.
- Only the handshake exchange is headless for real surfaces. Dispatch, events, and approvals over a real transport remain unimplemented.
- Ctrl+D over a real PTY remains untested by the probe. The probe child stub mirrors the `TuiSession` seam in `bootstrap.tsx`; update it there if the seam moves.
