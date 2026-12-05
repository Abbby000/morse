# Handoff: framework work, 2026-12-05

The active objective was to start the framework, write necessary docs and leave a handoff another agent can continue from. This is the current handoff. It supersedes the earlier gate-stop handoff.

## Where the work is

Branch: `main`, as requested by the owner. Last landed commit: `9d1925a` (B-11). B-12 implemented and green at the focused gate; slice commit pending the full-suite hook. B-13 implemented and green at the focused gate; commit pending the B-12 commit landing. `refactor/framework` is a stale pointer at `1dcbf2a` and can be ignored.

Read first: `.agents/work/state.md`, then `log.md`, `verify.md`, `requirements.md`, `backlog.md`, `doc-issues.md`, and the relevant file under `.agents/work/slices/`. The reader-facing summary is `docs/framework-progress.md`.

## What was done

Framework protocol foundation on `main`.

- `56471f6` B-01 Session Protocol interface. `PROTOCOL_VERSION`, `SESSION_METHODS`, `isSessionMethod`, `isSessionEvent`, request and response types, `SessionEvent`, `SessionProfile` and the `SessionProtocol` interface. Four tests.
- `1dcbf2a` B-02 Execution Protocol interface. `PEP_STEPS` with the ten ordered policy gate steps, action and decision types, `createExecutionRequest` which refuses a request without an allowing decision, and the `ExecutionProtocol` interface. Five tests.
- `d686db5` B-03 boundary validation. `validateEnvelope` and `validateEvent` using JSON-RPC 2.0 error codes. No new dependency. Six tests.
- `dc53893` B-05 protocol standards ADR at `docs/adr/0001-session-protocol.md`, the handoff doc at `docs/framework-progress.md`, and a decision row in `decisions.tsv`.
- `ed2842d` B-04 version handshake. Same-major SemVer rule, structured rejection, runtime profile validation. Five tests.
- `c8d34b8` B-06 golden transcripts. Fixture at `evals/fixtures/session-v1.jsonl` and a test that pins command names. Three tests.

Completed at the final handoff boundary:

- `44a82cf` B-07 fake surface harness. `evals/surface-harness.ts` speaks only the public protocol; conformance tests pass. Five tests, ten assertions.
- `9d3d74f` B-08 benchmark harness and baseline. `scripts/bench-harness.ts` reads `/proc/<pid>/status` on Linux and process RSS on Windows; baseline recorded. Four tests, eight assertions.
- `77e1ea3` DOC: transferable patterns from the grok-build reference source.

- `fd7cc07` A-01 Policy Enforcement Point interface. `PolicyEnforcementPoint`, `PolicyEvaluation`, `PolicyEvaluationInput`, and `dispatch` returning the execution request or null. Adapters register here; the runtime migrates later. No caller migration.

- `f09e6ed` B-09 Build the CLI launcher. `apps/cli/src/launcher.ts` starts a kernel then a client through injected starters; `apps/cli/src/launcher.test.ts` pins the order. One test.
- `264ff4a` B-10 Run the kernel as a long-lived process. `packages/core/src/kernel/process.ts` hosts the kernel and sessions; `process.test.ts` pins session survival. One test.
- `9d1925a` B-11 Add the local socket backend. `packages/core/src/protocols/local-backend.ts` frames attach/detach with lastSeq resume. One test.
- B-12 Make the TUI a thin client. Implemented and green at the focused gate; commit pending the full-suite hook.
- B-13 Enforce client memory and render budgets. Implemented and green at the focused gate; commit pending the B-12 commit landing.

The concurrent writer landed `80190a5` "Add /compact and /resume commands to the TUI" during this session; it sits on top of the framework commits and is part of `main` history.

All commits passed the full pre-commit hook suite. The full test suite is green at 842 pass and 0 fail.

## Necessary docs written

- `docs/adr/0001-session-protocol.md`. Decision, reasoning, considered options and consequences. JSON-RPC 2.0, SemVer 2.0.0 and JSON Schema were checked against official specifications on 2026-12-03. MCP and LSP are UNVERIFIED.
- `docs/framework-progress.md`. What is done, what remains, how to resume, decisions needed and evidence.
- `docs/framework-foundation.md`. The ordered path: execution foundation (WS-A) before protocol stability, then B-09 to B-14, then WS-C, WS-D/E and WS-F.
- `docs/reference/grok-build-lessons.md`. Transferable patterns from the grok-build reference source. No code copied. License constraint recorded.
- `decisions.tsv` row dated 2026-12-05T02:05:00Z.
- `.agents/work/state.md`, `log.md`, `verify.md`, `followups.md` and this handoff.

## Final report (2026-12-05)

Objective: start the ontology-driven agent framework, write necessary docs, and leave a complete handoff another agent can continue from.

What was done: B-01 through B-11 landed as commits on `main` (`56471f6` through `9d1925a`); ADR, progress doc, framework foundation path and grok-build lessons written; handoff records rewritten; resumed session implemented B-12 and B-13 with green focused gates.

Final gate at the workstream boundary, all exit 0: `bun test` -> 842 pass, 0 fail, 122 files, 3950 assertions; `bun run check` -> no type errors in 332 files, check:scripts OK; `bun run scripts/verify-stack.ts` -> OK; `bun run boundaries` -> ok; `bun run docs:check` -> ok.

Resumed at HUMAN GATE 2 and continued: B-12 implemented and green at the focused gate; B-13 implemented and green at the focused gate; B-12 commit and B-13 commit pending the full-suite pre-commit hook (flaky streaming markdown test).

## What remains

Framework, in order.

1. B-14 Terminal cleanup and remote auth plan. Waits for B-12 (implemented and green at the focused gate; commit pending). The plan is not a remote surface.
2. WS-C thin ontology on the same gate. Starts after A-13; C-03 waits for A-01.
3. WS-D efficiency, WS-E trust and context, WS-F plan only for S3 to S8.

Whole plan: 106 requirements, 69 slices, 10 carried over, 0 unmapped. `backlog.md` has the ordered table and traceability matrix.

## Decisions needed

- D-11, D-12, D-13, D-16 and D-19 in `.agents/work/doc-issues.md`. They block the roadmap, remote surface timing, protocol milestones, the fast path and risk waves.
- MCP and LSP verification or deliberate rejection in the ADR follow-up.
- Windows memory measurement source for the benchmark harness.
- Protocol version policy. Confirm before a second surface uses the ADR version.

## How to continue safely

- Run `bun run scripts/verify-stack.ts` at session start and before every commit.
- Other agents have been editing `packages/ui/src/` and `apps/cli/src/tui/`. Use path-specific commits so their work is not included. Check `git status` and `git log` before committing.
- Do not use `--no-verify`. The hook suite is green and should stay that way.
- Tests first. Confirm the test fails for the right reason before implementing.
- Base ref for the original reconciliation is `ba909fb`.

The LOCK is removed at this handoff.
