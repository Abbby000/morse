# Framework progress

Living handoff for the Session and Execution protocols and the thin client. Last updated 2026-12-05. The authoritative work state is `.agents/work/state.md`; this file is the reader-facing summary.

## What is done

- `docs/adr/0001-session-protocol.md`. Decision to frame commands and events as JSON-RPC 2.0 over newline-delimited JSON, version with SemVer 2.0.0, validate payloads with JSON Schema at the boundary, and negotiate a surface profile. JSON-RPC 2.0, SemVer 2.0.0 and JSON Schema types were read from their official specifications on 2026-12-03. MCP and LSP are marked UNVERIFIED.
- `packages/core/src/protocols/session.ts`. Session Protocol types only. Exports `PROTOCOL_VERSION`, `SESSION_METHODS`, `isSessionMethod`, `isSessionEvent`, `SessionRequest`, `SessionResponse`, `SessionEvent`, `SessionProfile`, `HandshakeResult`, `HandshakeRejection` and the `SessionProtocol` interface. Twelve commands from `ARCHITECTURE.md:388-396` are present. No transport, no caller migration. Commit `56471f6`.
- `packages/core/src/protocols/session.test.ts`. Four tests, 32 assertions. All pass.
- `packages/core/src/protocols/execution.ts`. Execution Protocol types only. Exports `PEP_STEPS` with the ten ordered steps from `ARCHITECTURE.md:302-312`, `ExecutionAction`, `PolicyDecision`, `ExecutionRequest`, `createExecutionRequest`, `CheckpointRef`, `ExecutionObservation`, `VerificationOutcome`, `ExecutionResult` and the `ExecutionProtocol` interface. No request can be framed without an allowing policy decision. Commit `1dcbf2a`.
- `packages/core/src/protocols/execution.test.ts`. Five tests, nine assertions. All pass.
- `packages/core/src/protocols/schema.ts` and `schema.test.ts`. Boundary validation with JSON-RPC 2.0 error codes. Six tests, eight assertions. All pass. Commit `d686db5`.
- `packages/core/src/protocols/handshake.ts` and `handshake.test.ts`. Version handshake with the same-major SemVer rule, structured rejection and runtime profile validation. Five tests, seven assertions. All pass. Commit `ed2842d`.
- `packages/core/package.json` exports the `./protocols` subpath.

- `evals/fixtures/session-v1.jsonl` and `evals/golden-transcripts.test.ts`. Golden transcript fixture and command-name pin. Three tests, eleven assertions. All pass. Commit `c8d34b8`.
- `evals/surface-harness.ts` and `evals/surface-conformance.test.ts`. Fake surface that speaks only the public protocol. Five tests, ten assertions. All pass. Commit `44a82cf`.
- `scripts/bench-harness.ts` and `scripts/bench-harness.test.ts`. Benchmark harness with Linux `/proc` parsing and Windows process-RSS fallback; self-check baseline recorded in `.agents/work/benchmark-baseline.md`. Four tests, eight assertions. Commit `9d3d74f`.
- `docs/reference/grok-build-lessons.md`. Transferable patterns from the grok-build reference source. No code copied.

- `packages/core/src/policy/types.ts`, `packages/core/src/policy/index.ts` and `packages/core/src/policy/pep.test.ts`. The single policy enforcement point (`PolicyEnforcementPoint`, `PolicyEvaluation`, `PolicyEvaluationInput`) with `dispatch` returning the execution request or null. Adapters register here; the runtime migrates later. No caller migration. Commit `fd7cc07`.

## Commits on main

- `56471f6` B-01 Session Protocol interface.
- `1dcbf2a` B-02 Execution Protocol interface.
- `d686db5` B-03 boundary schema validation.
- `ed2842d` B-04 version handshake and negotiation.
- `dc53893` B-05 protocol standards ADR and this handoff document.
- `c8d34b8` B-06 golden transcripts.
- `03ec75b` DOC: Update framework progress with committed slices.
- `44a82cf` B-07 Add the fake surface harness.
- `9d3d74f` B-08 Build the benchmark harness and record baseline.
- `77e1ea3` DOC: Record transferable patterns from the grok-build reference.
- `80190a5` Add /compact and /resume commands to the TUI (concurrent writer; landed during the framework session).
- `fd7cc07` A-01 Define the Policy Enforcement Point interface.
- `f09e6ed` B-09 Build the CLI launcher.

Every commit passed the full pre-commit hook suite. `main` is the working branch as requested by the owner.

## What is not done yet

In dependency order. All slice specs are under `.agents/work/slices/`.

1. B-05 ADR follow-up. MCP and LSP are marked UNVERIFIED. Either verify them against official specifications for a chosen version, or record them as deliberately not adopted with reasons.
2. B-10 Kernel is a long-lived process. Waits for B-09 (green at `f09e6ed`).
3. B-11 Local socket backend. Waits for B-10.
4. B-11 Local socket backend. Waits for B-10.
5. B-12 Thin TUI client. Waits for B-11 and A-13. This is the surfaces-document S0 exit.
6. B-13 Client memory and render budgets. Waits for B-12. Budgets come from the B-08 baseline.
7. B-14 Terminal cleanup and remote auth plan. Waits for B-12. The plan is not a remote surface.
8. WS-C thin ontology on the same gate. Starts after A-13; C-03 waits for A-01.
9. WS-D efficiency, WS-E trust and context, WS-F plan only for S3 to S8.

## How to resume

The ordered path is `docs/framework-foundation.md`. It reconciles this file with the architecture roadmap: finish the execution foundation (WS-A) before treating the protocol as stable, and do not redo B-01 through B-06.

- Branch `main`, as requested by the owner. `refactor/framework` is a stale pointer at `1dcbf2a`.
- Read `.agents/work/state.md` first, then `log.md`, `verify.md`, `HANDOFF.md`, `requirements.md`, `backlog.md` and the relevant slice spec.
- Run `bun run scripts/verify-stack.ts` at session start and before every commit.
- Other agents have been editing `packages/ui/src/` and `apps/cli/src/tui/`. Use path-specific commits so their work is not included. Check `git status` and `git log` before committing.
- Do not use `--no-verify`. If a hook fails on concurrent work, record it and wait or fix the cause in its own slice.
- Base ref for diffs is `ba909fb`. Ten earlier slices are recorded as `done (carried over)` with commit hashes in `backlog.md`.

## Decisions still needed

- D-08 to D-24 in `.agents/work/doc-issues.md`. D-11, D-12, D-13, D-16 and D-19 block framework and surface work.
- Protocol version policy. This ADR uses `1.0.0` and SemVer. Confirm before a second surface uses it.
- Memory budget measurement on Windows. The spec names `/proc/<pid>/status`; an equivalent source must be chosen and recorded.
- MCP and LSP verification or deliberate rejection in B-05.

## Evidence

- Final gate at the workstream boundary, 2026-12-05: `bun test` -> 842 pass, 0 fail, 122 files, 3950 assertions; `bun run check` -> no type errors in 332 files, then `check:scripts` passes; `bun run scripts/verify-stack.ts` -> `verify-stack: OK (manifest matches reality)`; `bun run boundaries` -> `boundaries ok`; `bun run docs:check` -> generated files ok, 3 pass, 0 fail. All exited 0.
- `bun test packages/core/src/protocols` -> 20 pass, 0 fail, 56 assertions.
- `bun test evals/golden-transcripts.test.ts` -> 3 pass, 0 fail, 11 assertions.
- `bun test evals/surface-conformance.test.ts` -> 5 pass, 0 fail, 10 assertions.
- `bun test scripts/bench-harness.test.ts` -> 4 pass, 0 fail, 8 assertions.

Final handoff state: B-01 through B-08 implemented and committed on `main`; ADR, progress doc and grok-build lessons written; full gate green; handoff records current; stopped at HUMAN GATE 2.
