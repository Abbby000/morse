# Memory and ontology - verified gap findings

Source of intent: `docs/canonical/architecture/03-memory-ontology/`.
Status from code and tests only.

| Slice                                          | Actual status               | Evidence                                                                                                                                                                                            |
| ---------------------------------------------- | --------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| World-model store (entities, relations, ids)   | done                        | `packages/core/src/ontology/world-model.ts:43-162`, `ids.ts:6-33`; `world-model.test.ts`                                                                                                            |
| Read receipts + hash staleness                 | done, wired                 | `tools/read.ts:46`, `tools/edit.ts:56-64,126`, `world-model.ts:121-160`; `projection.test.ts:89-99`                                                                                                 |
| Projection under caller budget                 | done                        | `ontology/projection.ts:66-116`, `context/assemble.ts:8-34`; agent allowance `agent/agent.ts:149-156`                                                                                               |
| Rendered-field sanitizer                       | done                        | `ontology/sanitize.ts:22-28` used at `projection.ts:39-44,87`; running eval case `evals/injection.ts:252-267`                                                                                       |
| Raw-text span ingestion / free-text projection | not started                 | No `projectTextSpan`/`spanFromText`; `projection.ts:37-46` renders only type/path/hash; blocked case `evals/injection.ts:270-284`                                                                   |
| Message-span classifier for chat history       | not started                 | No `MessageSpan`/`projectMessageSpans`; blocked case `evals/injection.ts:285-291`                                                                                                                   |
| Trust labels across the whole prompt           | partial                     | `canActAsInstruction` only used by `ontology/projection.ts`; data section is still concatenated into system `instructions` (`agent.ts:209-212`, asserted `projection.test.ts:149-152`)              |
| Provenance on claims/evidence                  | in flight, not settled      | Uncommitted edits to `verify/types.ts:14,24,30-34` and `verify/verify.ts:38-66`; the loop still records no provenance (`agent.ts:344-349,508-519`)                                                  |
| Core + code-workspace packs                    | done as data                | `ontology/packs/core.ts:17-95`, `packs/code-workspace.ts:3-56`; both tested                                                                                                                         |
| Pack quality gate                              | in flight, not settled      | Untracked `packs/gate.ts`, `gate.test.ts`; not exported by `packs/index.ts`; no script calls `validatePack`; no eval-based gate                                                                     |
| Pack loading / `extends` resolution            | not started                 | `extends` only declared and validated; no resolver; `constraintPep` takes an explicit pack list (`constraints.ts:410-432`); no host references `CORE_PACK`                                          |
| Constraint engine                              | done in isolation, unwired  | `constraints.ts:343-432` + `constraints.test.ts`; production-unused, only `agent/invariants.test.ts:634,650`; no host constructs a `pep` (grep apps: none; `apps/cli/src/agents.ts:56-81`)          |
| Scoped expiring approvals                      | done in isolation, unwired  | `agent/approval.ts:276-340`; hosts use a plain `Set<string>` instead (`apps/cli/src/approve.ts:145-182`); never writes the verification ledger                                                      |
| Ledger core + resolution                       | done                        | `verify/verify.ts:10-103`, `verify/types.ts`; `verify.test.ts` covers support/refute/stale/unsupported/no-claims                                                                                    |
| Completion gating in the loop                  | partial                     | `agent.ts:337-356,504-533` only attaches `verification` to `RunResult`; no host passes `acceptance` (grep apps: none), run still ends `end_turn` unverified                                         |
| Ledger-derived report                          | function done, no producer  | `verify/report.ts:18-50`; consumer `scripts/check-report.ts:33-36` is not in `package.json`; no ledger event/file is ever written (`agent/types.ts:140-165`, `RunResult` `types.ts:186-194`)        |
| Replay verification                            | partial (ledger-level only) | `verify/replay.ts:35-94` + tamper tests; no session/journal replay against a ledger; CLI `--replay` re-renders events (`apps/cli/src/main.ts:85-90`, `classic/record.ts:35`), not claim resolutions |
| Compaction determinism / retention             | partial                     | Deterministic plan and newest-group/tool-round rules `context/compaction.ts:71-91`; no protected goal/criteria/plan/entities/open-claims retention; summary is a model call (`agent.ts:429-440`)    |
| Compaction usage purpose marker                | not started                 | `Usage` is only input/output (`agent/types.ts:39`); summary usage folded into totals (`agent.ts:430-434`); `journal.usage` has no purpose (`events/journal.ts:72-74`)                               |
| Latency attribution                            | done                        | `AgentConfig.now` (`types.ts:212`), split at `agent.ts:383-403,429-446`; fake-clock tests `attribution.test.ts:16-124`                                                                              |
| Token attribution per purpose/turn/model       | not started                 | No such fields on `Usage`; no test                                                                                                                                                                  |
| Journal replayability                          | partial                     | `events/journal.ts:58-132` is a write-only sink; mutation sequencing exists; no reader/replayer of journal events in core                                                                           |
| Checkpoint (mutation + session)                | done                        | `agent/checkpoint.ts:23-68`, session checkpoint `agent.ts:159-195`; `checkpoint.test.ts`                                                                                                            |
| Ontology A/B experiment                        | not started                 | `09-ontology-harness-advantage.md` is rationale only; no experiment code or recorded verdict                                                                                                        |

## Genuinely remaining gaps, in dependency order

1. Ledger persistence/emission: no `AgentEvent`, `RunResult`, checkpoint, or journal field carries the ledger, so report and replay have no real input. Needs a ledger record in the session stream.
2. Ledger provenance from the loop: even with the in-flight `trust` fields, `recordClaim`/`recordEvidence` calls never pass provenance, so resolution always sees `undefined`.
3. Host wiring for acceptance criteria: completion gating exists only as an optional core API; no CLI/server path supplies criteria or surfaces `verification`.
4. Pack loading and `extends` resolution: packs are static constants; nothing composes core + code-workspace at runtime.
5. Constraint engine integration: no host builds a `pep` at all, so `constraintPep` is never in a real dispatch path; shipped packs contain only prose constraints, which the engine can only treat as advisory.
6. Scoped approvals: replace the CLI's permanent `Set<string>` with `createScopedApprovals`, persist grants, and attach them to the ledger.
7. Text-span ingestion, free-text projection, message-span classifier: unblocks the 3 injection cases; also requires a structural prompt split rather than a header inside the system message.
8. Compaction retention contract: protect goal, acceptance criteria, plan, entities, open claims; then emit summary usage with a `purpose`.
9. Token attribution fields (`purpose`, `turnIndex`, `model`) on the existing usage event.
10. Session-level replay driver: load recorded journal/ledger, re-derive resolutions, diff, report remainder; golden session fixture.
11. Pack quality gate integration: export it, call it from a check, verify test refs exist, add evals for packs, add a prune check.
12. Ontology on/off experiment with pre-registered kill criteria.

## Docs vs code mismatches

- `03-memory-ontology/README.md` and `architecture/README.md:55-63` say Part 3 is only "world model and start of packs"; packs, constraint engine, sanitizer, report, replay, and latency are already in code.
- `01-world-model.md:25-29` says the rendered-field sanitizer is missing; `sanitize.ts` exists, is exported, tested, and used.
- `04-trust-labels-provenance.md:12-16` says 13 pass / 4 blocked; actual is 14 run cases + 3 blocked (`evals/injection.ts`).
- `05-claim-evidence-ledger.md:22-27` says the report and replay remain; `report.ts` and `replay.ts` exist with tests, though unwired/unfed.
- `07-token-latency-attribution.md:9-16` says there is no clock to inject; `now()` is injected and latency is recorded and fake-clock tested. Its purpose-marker claim is still accurate.
- `08-replay-verification.md:22-27` treats replay as not started; the pure ledger replay diff landed, but the session-level replay it describes has not.
- `02-ontology-packs.md:25-28` says pack files are in another agent's tree; they are committed, while only `gate.ts`/`gate.test.ts` are untracked.
- `03-constraint-engine.md:15-20` says allow-always approvals write to the ledger; the running CLI uses a non-expiring set and `ScopedApprovals` is unused.
- `packages/core/src/ontology/README.md:10-16` omits `sanitize.ts`, `constraints.ts`, and `packs/`; `verify/README.md:10-14` omits `report.ts` and `replay.ts`.

## Confidence notes

- `verify/types.ts` and `verify/verify.ts` changed while being read (now modified in git status); the provenance/trust row is a mid-edit snapshot, not settled.
- Tests were not run; "done" means implementation plus test presence were observed, not that the suite is green.
- Pack gate files are untracked, so marked in flight per the concurrent-worktree rule.
- No `TODO`/`FIXME`/"not implemented" markers in `packages/core/src`, and no skipped/todo tests anywhere in the repo. Missing work appears as absent exports, unwired modules, and blocked eval cases.
- `protocols/execution.ts:84-90` defines `ExecutionProtocol` with no implementer; `ExecutionObservation`/`VerificationOutcome` are types without runtime.
