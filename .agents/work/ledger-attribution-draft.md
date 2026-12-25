# D-01 / D-02 design draft: token and latency attribution

Status: design only. No code changes in this draft.

## 0. First, fix the slice text (decision gate before any coding)

The slice files do not match the tree as it stands today:

- D-01 lists `packages/core/src/internal/events/journal.ts` as its only source
  file (`.agents/work/slices/D-01.md:16`), and D-02 lists the same path
  (`.agents/work/slices/D-02.md:16`). That directory does not exist. A glob for
  `packages/core/src/internal/**` returned no files. The real journal is
  `packages/core/src/events/journal.ts`, with tests at
  `packages/core/src/events/journal.test.ts`.
- The acceptance command in both slices runs the nonexistent path
  (`.agents/work/slices/D-01.md:32`, `.agents/work/slices/D-02.md:32`). As
  written it can only fail. Correct command:
  `bun test packages/core/src/events/journal.test.ts`.
- The slice file lists are also too small for the work. D-01 must change the
  event type in `packages/core/src/agent/types.ts` and the call sites in
  `packages/core/src/agent/agent.ts`, not only the journal. Realistic touched
  set: `types.ts`, `events/journal.ts`, `agent/agent.ts`, plus tests in
  `events/journal.test.ts` and `agent/agent.test.ts`. That is 5 files, over
  the 3-file budget recorded in `.agents/work/backlog.md:158` and
  `.agents/work/backlog.md:159`. The budget or the file list must be fixed
  before coding starts.
- D-01 depends on C-06 (`.agents/work/slices/D-01.md:6`). C-06 is still
  pending (`.agents/work/slices/C-06.md:7`) and its target file
  `packages/core/src/verify/report.ts` (`.agents/work/slices/C-06.md:16`) is
  absent from `packages/core/src/verify/` (directory holds only `index.ts`,
  `README.md`, `types.ts`, `verify.test.ts`, `verify.ts`). So the stated
  precondition (`.agents/work/slices/D-01.md:20`) is not met yet. This design
  does not need C-06's report to exist, but the gate must be acknowledged:
  either land C-06 first, or record a waiver.

## 1. Two different "ledgers" — pick the right home

There are two record-keeping systems in core. The design must not mix them.

### 1a. Verification ledger (`packages/core/src/verify/`)

- `VerificationLedger` holds only `evidence`, `mutations`, and `claims`
  (`packages/core/src/verify/types.ts:25`). `recordEvidence`,
  `recordMutation`, and `recordClaim` are pure append functions
  (`packages/core/src/verify/verify.ts:8`, `packages/core/src/verify/verify.ts:17`,
  `packages/core/src/verify/verify.ts:28`).
- `Evidence` has `id`, `kind`, `subject`, `summary`, `at`, and optional
  `exitCode` (`packages/core/src/verify/types.ts:4`). There is no token field
  and no duration field.
- Claim resolution (`resolveClaims`, `packages/core/src/verify/verify.ts:36`)
  and `completionStatus` (`packages/core/src/verify/verify.ts:62`) use only
  `id`, `subject`, `at`, `exitCode`, and `evidenceIds`. Adding token or
  latency fields here would not change any decision these functions make, and
  would force every evidence literal to carry numbers nobody reads.

Recommendation: **do not extend `VerificationLedger` in D-01 or D-02.** The
slices already point at the journal only (`.agents/work/slices/D-01.md:16`).
If a later report (C-06) needs run totals, it can sum the journal's usage
events. That keeps one writer for attribution: the journal.

### 1b. Run journal (`packages/core/src/events/journal.ts`)

- `RunJournal` is the single writer for agent events
  (`packages/core/src/events/journal.ts:37`). Its `usage(usage)` method emits
  `{ type: "usage", usage }` verbatim (`packages/core/src/events/journal.ts:25`,
  `packages/core/src/events/journal.ts:54`).
- The `usage` event type is `{ type: "usage"; usage: Usage }`
  (`packages/core/src/agent/types.ts:128`), and `Usage` is exactly
  `{ inputTokens: number; outputTokens: number }`
  (`packages/core/src/agent/types.ts:36`).

All D-01/D-02 fields below go on these event records.

## 2. Current state: where the numbers already exist

### Tokens (D-01)

- The provider boundary already returns per-turn counts: `TurnOutput.usage`
  (`packages/core/src/ports/model.ts:38`). The scripted provider returns the
  scripted counts, defaulting to zero
  (`packages/core/src/providers/scripted.ts:64`).
- The retry wrapper reports usage once per successful call through `onUsage`
  (`packages/core/src/agent/request.ts:41`, `packages/core/src/agent/request.ts:54`).
  Failed attempts report nothing, because a failed call returns no
  `TurnOutput` (`packages/core/src/agent/request.ts:43`).
- Normal turns: the agent loop adds `output.usage` to the run total and calls
  `journal.usage(output.usage)` (`packages/core/src/agent/agent.ts:421`,
  `packages/core/src/agent/agent.ts:425`). So one usage event per turn
  already exists. The slice test ("each turn event carries prompt and
  completion token counts from the scripted provider",
  `.agents/work/slices/D-01.md:24`) is therefore mostly about proving this
  and adding attribution around it.
- Compaction summaries: `summarize()` passes `onUsage` into
  `requestWithRetry` (`packages/core/src/agent/agent.ts:291`), and the caller
  folds those counts into the run total and cost
  (`packages/core/src/agent/agent.ts:406`). But it never calls
  `journal.usage`. Compaction tokens are invisible in the event stream; they
  only appear inside the final `run_complete` total
  (`packages/core/src/agent/agent.ts:379`).
- Cost is already computed per turn (`costOf`,
  `packages/core/src/agent/agent.ts:368`, applied at
  `packages/core/src/agent/agent.ts:423`) but is only surfaced as a run total
  on `run_complete` (`packages/core/src/agent/agent.ts:383`).
- The context tracker stores only the last input count
  (`packages/core/src/context/compaction.ts:14`); it is a budget helper, not
  an attribution record.

### Latency (D-02)

- The only duration in the system is run-level: `durationMs` on
  `run_complete` (`packages/core/src/agent/types.ts:135`), computed as
  `Date.now() - startedAt` (`packages/core/src/agent/agent.ts:380`).
  `startedAt` is set after setup and restore
  (`packages/core/src/agent/agent.ts:355`, `packages/core/src/agent/agent.ts:364`),
  so setup time is excluded, while tool execution, compaction waits, and
  approval waits are all lumped into the one number.
- There is no injected clock anywhere in `packages/core/src/agent/` or
  `packages/core/src/events/`. The agent reads the wall clock directly at
  `packages/core/src/agent/agent.ts:364` and `packages/core/src/agent/agent.ts:380`
  (and for evidence stamps at `packages/core/src/agent/agent.ts:486` and
  `packages/core/src/agent/agent.ts:502`). No `performance.now` appeared in
  the `packages/core/src` grep for duration/clock terms.
- The scripted provider has no clock hook: `ScriptedTurn` has text,
  reasoning, calls, continuation, usage, chunk size, and failure only
  (`packages/core/src/providers/scripted.ts:5`). D-02's approach line says
  "Use a clock injected from the scripted provider"
  (`.agents/work/slices/D-02.md:28`). Today there is nothing to inject into;
  the test must bring its own clock (see §4).
- Retry backoff sleeps on real timers for 500/1000/2000 ms
  (`packages/core/src/agent/request.ts:8`, `packages/core/src/agent/request.ts:67`).
  Any test that measures with the real clock will wait real time and assert
  on real elapsed time. D-02 forbids wall-clock assertions
  (`.agents/work/slices/D-02.md:44`), so duration measurement must use an
  injected `now()` that the test controls. With a fake clock, the real sleep
  still happens but does not move the fake time, so results stay exact.

### Consumers that constrain the shape

- The CLI counts one "turn" per usage event while a run is active
  (`apps/cli/src/tui/state/state.ts:232`). If compaction usage were emitted
  as a plain usage event today, the CLI turn count would silently inflate.
  This is why the `purpose` field in §3 is required, not decorative.
- Many test fixtures construct `{ type: "usage", usage: {...} }` literals
  with no extra fields (for example
  `apps/cli/src/tui/state/state.test.ts:249`,
  `apps/cli/src/render.test.ts:64`, `verify-interface.ts (removed):58`). If new
  fields were required on the event type, every one of those fixtures breaks
  and the slice blows its file budget. New fields must be optional in the
  type, and always set by the journal in practice.
- There is exactly one production caller of `journal.usage`:
  `packages/core/src/agent/agent.ts:425`. Changing the journal signature is
  contained.

## 3. D-01 design: fields on the usage record

Extend the usage event beside the existing `usage` object. Do not rename
`inputTokens`/`outputTokens` to prompt/completion: the rename would touch
every consumer for zero information gain. The slice's "prompt and completion
token counts" (`.agents/work/slices/D-01.md:24`) map to the existing fields.

| Field                | Type                                                     | Meaning                                                  | Source today                                                                                                                                            |
| -------------------- | -------------------------------------------------------- | -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `usage.inputTokens`  | number (existing)                                        | Prompt tokens for this call                              | `TurnOutput.usage` (`packages/core/src/ports/model.ts:38`)                                                                                              |
| `usage.outputTokens` | number (existing)                                        | Completion tokens for this call                          | same                                                                                                                                                    |
| `purpose`            | `"turn" \| "compaction_summary"` (new, optional in type) | Which kind of model call spent the tokens                | turn loop (`packages/core/src/agent/agent.ts:419`) vs `summarize()` (`packages/core/src/agent/agent.ts:278`)                                            |
| `turnIndex`          | number (new, optional in type)                           | 0-based loop index for turn calls; absent for compaction | loop counter (`packages/core/src/agent/agent.ts:395`)                                                                                                   |
| `model`              | string (new, optional in type)                           | Model slug that spent the tokens                         | already known per run (`packages/core/src/agent/agent.ts:381`)                                                                                          |
| `costUsd`            | number (new, optional)                                   | Spend for this call, only when `tokenCost` is configured | `costOf` (`packages/core/src/agent/agent.ts:368`), mirroring the existing optional `costUsd` on `run_complete` (`packages/core/src/agent/types.ts:138`) |

Rules:

- `RunJournal.usage` takes one attribution object:
  `usage({ usage, purpose, turnIndex?, model, costUsd? })`. Update the single
  production caller (`packages/core/src/agent/agent.ts:425`) and the existing
  journal test call (`packages/core/src/events/journal.test.ts:55`).
- Emit a compaction usage event from the `summarize()` callback site
  (`packages/core/src/agent/agent.ts:406`) with `purpose:
"compaction_summary"`. Its attempt journal is silent
  (`packages/core/src/agent/agent.ts:285`); the real journal must receive the
  usage event explicitly. That is the one genuinely missing emission.
- Failed or discarded attempts emit no usage event. This is forced by the
  code: `onUsage` fires only on the two success paths
  (`packages/core/src/agent/request.ts:41`, `packages/core/src/agent/request.ts:54`),
  and a thrown call returns no usage. Do not invent counts for failed calls.
- Sum invariant: the sum of all usage events (both purposes) must equal the
  `run_complete.usage` total (`packages/core/src/agent/agent.ts:379`). The
  tests below assert this.

Smallest change per file: `agent/types.ts` (event variant, ~6 lines),
`events/journal.ts` (signature + emit, ~8 lines), `agent/agent.ts` (two call
sites, ~10 lines). No provider change (`.agents/work/slices/D-01.md:44`),
no verify-ledger change.

## 4. D-02 design: model vs framework latency

Fields:

| Field         | Type                   | Meaning                                                                                                                                                   | Where                     |
| ------------- | ---------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------- |
| `modelMs`     | number (new, optional) | Time inside model calls (including retries) for this usage record, measured with the injected clock around the `turn()` / `summarize()` await             | usage event               |
| `frameworkMs` | number (new, optional) | Run-window remainder: `durationMs` minus the sum of all `modelMs`. Covers tool execution, compaction loop overhead, approval waits, and agent bookkeeping | `run_complete` event only |

How to measure, smallest wiring that keeps tests deterministic:

1. Add `now?: () => number` to `AgentConfig`
   (`packages/core/src/agent/types.ts:168`), defaulting to `Date.now`. Replace
   only the two duration reads: `startedAt` (`packages/core/src/agent/agent.ts:364`)
   and the `durationMs` computation (`packages/core/src/agent/agent.ts:380`).
   Leave the evidence/mutation stamps (`packages/core/src/agent/agent.ts:486`,
   `packages/core/src/agent/agent.ts:502`) on `Date.now` in this slice; they
   are a separate concern (§7).
2. Around `await turn(signal, journal)`
   (`packages/core/src/agent/agent.ts:419`) and around the `summarize()` call
   (`packages/core/src/agent/agent.ts:406`), read `now()` before and after;
   pass the delta as `modelMs` into `journal.usage(...)` from §3. Retry
   backoff sleeps (`packages/core/src/agent/request.ts:67`) fall inside this
   window. In production (real clock) that is honest: the run really waited.
   In tests (fake clock) the sleep does not advance fake time, so numbers
   stay exact. State this in the field comment.
3. In `finishRun` (`packages/core/src/agent/agent.ts:373`), compute
   `frameworkMs = durationMs - sum(modelMs)` over every usage record of the
   run, compaction included, and add it to the `run_complete` detail. The
   journal needs no change here: `RunCompleteDetail` is derived by `Omit`
   from the event type (`packages/core/src/events/journal.ts:11`), so it
   picks up the new optional field automatically.
4. Test-side clock: the test wraps the scripted provider in an object whose
   `streamTurn` advances a counter by a fixed amount per call, and passes
   `now: () => counter` in the agent config. No change to
   `scripted.ts` is needed. This satisfies the intent of
   `.agents/work/slices/D-02.md:28` (deterministic, provider-driven clock)
   without adding a clock to the scripted provider's public shape. Note
   `scriptedAgent` spreads the caller config into `createAgent`
   (`packages/core/src/agent/agent-support.test.ts:132`), so a test can pass
   `now` through it today once the config field exists; no test-helper change
   is required.

Definition honesty: "framework latency" here is a residual, not a direct
measurement of framework code. Name it `frameworkMs` per the slice test
(`.agents/work/slices/D-02.md:24`), but document it as "everything in the
run window that was not a model call". Per-tool latency is out of scope (§7).

## 5. Tests that prove each slice

Existing style to follow: journal unit tests compare full event arrays
(`packages/core/src/events/journal.test.ts:13`); agent tests use
`scriptedAgent` with scripted usage counts and assert on `result.usage`
(for example `packages/core/src/agent/agent.test.ts:91`).

### D-01 tests (`events/journal.test.ts`, `agent/agent.test.ts`)

1. `usage events carry turn attribution beside the token counts`
   (journal unit). Call the new `journal.usage({ usage: { inputTokens: 1,
outputTokens: 2 }, purpose: "turn", turnIndex: 0, model: "m" })`.
   Assert the emitted event deep-equals
   `{ type: "usage", usage: { inputTokens: 1, outputTokens: 2 }, purpose:
"turn", turnIndex: 0, model: "m" }`.
   (Extends the shape test at `packages/core/src/events/journal.test.ts:50`.)
2. `each turn event carries prompt and completion token counts from the scripted provider`
   (agent level; the slice's own test, `.agents/work/slices/D-01.md:24`).
   Script two turns with usage `{ inputTokens: 10, outputTokens: 5 }` then
   `{ inputTokens: 20, outputTokens: 6 }`, the first returning a tool call.
   Collect events via `onEvent`. Assert: exactly 2 usage events;
   `inputTokens` are `[10, 20]`; `outputTokens` are `[5, 6]`;
   `turnIndex` are `[0, 1]`; every `purpose` is `"turn"`; every `model` is
   the test model slug; and the sum of the events equals `result.usage`
   (`{ inputTokens: 30, outputTokens: 11 }`, matching the existing assertion
   style at `packages/core/src/agent/agent.test.ts:91`).
3. `compaction summary usage is emitted with its own purpose`
   (agent level). Drive a compaction the way the existing compaction test
   does (compaction usage already asserted on the result at
   `packages/core/src/agent/agent.test.ts:952`). Assert exactly one usage
   event has `purpose: "compaction_summary"`, that its counts equal the
   summary call's scripted usage, and that the sum invariant from §3 still
   holds against `run_complete.usage`.
4. Regression: the existing journal shape test
   (`packages/core/src/events/journal.test.ts:50`) still passes with the
   updated `usage(...)` call, and `run_complete` still carries
   `usage` + `durationMs` (`packages/core/src/events/journal.test.ts:63`).

### D-02 tests (`agent/agent.test.ts`; no wall clock anywhere)

5. `framework and model latency are recorded separately`
   (the slice's own test, `.agents/work/slices/D-02.md:24`). Fake clock
   starts at 0. Wrap the scripted provider so each `streamTurn` advances the
   clock by 120. Script two plain turns, no tools. Assert: each usage event
   has `modelMs: 120`; `run_complete.durationMs` is `240`; and
   `run_complete.frameworkMs` is `0`.
6. `tool time lands in framework latency, not model latency`. Same fake
   clock; use a stub tool (via the `testDeps` overrides parameter,
   `packages/core/src/agent/agent-support.test.ts:85`) whose `execute`
   advances the clock by 45. Script: turn (tool call), then final turn.
   Assert: usage `modelMs` values are `[120, 120]`;
   `run_complete.durationMs` is `285`; `run_complete.frameworkMs` is `45`.
7. `retry attempts count inside model latency once, deterministically`.
   Script one transient failure then success (scripted failures exist at
   `packages/core/src/providers/scripted.ts:14`; the wrapper advances 100
   per attempt). Run the whole scenario twice with fresh fake clocks.
   Assert both runs produce exactly one committed usage event with
   `modelMs: 200`, no usage event for the failed attempt, and identical
   `durationMs`/`frameworkMs` across the two runs. This asserts the
   no-wall-clock rule (`.agents/work/slices/D-02.md:44`) by construction:
   the real 500 ms backoff sleep (`packages/core/src/agent/request.ts:67`)
   cannot move the fake clock.

## 6. Build order

1. **Gate fix (no code):** correct the journal path in both slice files,
   raise the file budget to 5 (or explicitly allow `types.ts` +
   `agent.ts`), and record whether C-06 is landed or waived (§0).
2. **D-01 types + journal:** optional attribution fields on the usage event
   (`packages/core/src/agent/types.ts:128`); new `RunJournal.usage`
   signature (`packages/core/src/events/journal.ts:25`).
3. **D-01 wiring:** turn call site (`packages/core/src/agent/agent.ts:425`)
   and compaction emission (`packages/core/src/agent/agent.ts:406`); update
   the journal test call (`packages/core/src/events/journal.test.ts:55`).
4. **D-01 tests:** tests 1–4 above. Run
   `bun test packages/core/src/events/journal.test.ts packages/core/src/agent/agent.test.ts`,
   then the slice gates (`bun run check`, `bun run boundaries`,
   `bun run docs:check`). Consumer safety: because the new fields are
   optional in the type, CLI fixtures such as
   `apps/cli/src/tui/state/state.test.ts:249` keep compiling unchanged.
   Follow-up (outside slice budget): teach the CLI reducer to count turns
   only for `purpose: "turn"` (`apps/cli/src/tui/state/state.ts:232`), with
   a state test beside `apps/cli/src/tui/state/state.test.ts:247`.
5. **D-02 clock:** add `now` to `AgentConfig`
   (`packages/core/src/agent/types.ts:168`); measure the two awaits
   (`packages/core/src/agent/agent.ts:419`, `packages/core/src/agent/agent.ts:406`);
   compute `frameworkMs` in `finishRun` (`packages/core/src/agent/agent.ts:373`).
6. **D-02 tests:** tests 5–7 above, then the same gates as step 4.

## 7. Out of scope

- Any change to `VerificationLedger`, `Evidence`, `ClaimInput`, or
  `resolveClaims` (`packages/core/src/verify/types.ts:25`,
  `packages/core/src/verify/verify.ts:36`). Evidence-level latency
  (`durationMs` on `Evidence`, stamped from
  `packages/core/src/agent/agent.ts:486`) is a possible later slice, not this one.
- Provider or wire-format changes (`.agents/work/slices/D-01.md:44`). Token
  counts keep the existing `inputTokens`/`outputTokens` names
  (`packages/core/src/agent/types.ts:36`).
- Token counts for failed attempts. They do not exist in code today
  (`packages/core/src/agent/request.ts:41` fires only on success).
- Per-tool latency fields and per-phase timing inside the agent loop.
  `frameworkMs` is an aggregate residual by design (§4).
- Wall-clock performance budgets in CI. REQ-029 asks that token and latency
  budgets be enforced in CI (`.agents/work/requirements.md:35`), but that
  enforcement (a `check-perf-budgets` gate over recorded runs) needs this
  attribution landed first and is its own slice.
- CLI display changes. The CLI keeps summing `event.usage` as today
  (`apps/cli/src/tui/state/state.ts:238`); only its internal turn counter
  needs the `purpose` follow-up noted in §6 step 4.
- Changing the evidence/mutation `Date.now()` stamps
  (`packages/core/src/agent/agent.ts:486`, `packages/core/src/agent/agent.ts:502`)
  to the injected clock. One-line each, but they feed staleness logic
  (`packages/core/src/verify/verify.ts:50`) and deserve their own test.
