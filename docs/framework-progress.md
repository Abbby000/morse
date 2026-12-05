# Framework progress

Living handoff for the Session and Execution protocols and the thin client. Last updated 2026-12-05. The authoritative work state is `.agents/work/state.md`; this file is the reader-facing summary.

## What is done

- `docs/adr/0001-session-protocol.md`. Decision to frame commands and events as JSON-RPC 2.0 over newline-delimited JSON, version with SemVer 2.0.0, validate payloads with JSON Schema at the boundary, and negotiate a surface profile. JSON-RPC 2.0, SemVer 2.0.0 and JSON Schema types were read from their official specifications on 2026-12-03. MCP and LSP are marked UNVERIFIED.
- `packages/core/src/protocols/session.ts`. Session Protocol types only. Exports `PROTOCOL_VERSION`, `SESSION_METHODS`, `isSessionMethod`, `isSessionEvent`, `SessionRequest`, `SessionResponse`, `SessionEvent`, `SessionProfile`, `HandshakeResult`, `HandshakeRejection` and the `SessionProtocol` interface. Twelve commands from `ARCHITECTURE.md:388-396` are present. No transport, no caller migration.
- `packages/core/src/protocols/session.test.ts`. Four tests, 32 assertions. All pass.
- `packages/core/src/protocols/execution.ts`. Execution Protocol types only. Exports `PEP_STEPS` with the ten ordered steps from `ARCHITECTURE.md:302-312`, `ExecutionAction`, `PolicyDecision`, `ExecutionRequest`, `createExecutionRequest`, `CheckpointRef`, `ExecutionObservation`, `VerificationOutcome`, `ExecutionResult` and the `ExecutionProtocol` interface. No request can be framed without an allowing policy decision.
- `packages/core/src/protocols/execution.test.ts`. Five tests, nine assertions. All pass.
- `packages/core/src/protocols/schema.ts` and `schema.test.ts`. Boundary validation with JSON-RPC 2.0 error codes. Six tests, eight assertions. All pass.
- `packages/core/package.json` exports the `./protocols` subpath.

## Commits on main

- `56471f6` B-01 Session Protocol interface.
- `1dcbf2a` B-02 Execution Protocol interface.
- `d686db5` B-03 boundary schema validation.

All three passed the full pre-commit hook suite. `main` is the working branch as requested by the owner.

## What is not done yet

In dependency order. All slice specs are under `.agents/work/slices/`.

1. B-04 version handshake. Compare `protocolVersion` with SemVer rules and refuse incompatible peers.
2. B-05 close the ADR. Either verify MCP and LSP against official specs for a chosen version, or record them as deliberately not adopted with reasons.
3. B-04 version handshake. Compare `protocolVersion` with SemVer rules and refuse incompatible peers.
4. B-05 close the ADR. Either verify MCP and LSP against official specs for a chosen version, or record them as deliberately not adopted with reasons.
5. B-06 contract tests and golden transcripts. Pin the envelope so a field rename fails a test.
6. B-07 fake surface harness. A transport-agnostic fake that speaks only the Session Protocol.
7. B-08 benchmark harness first, with pseudo-terminal, scripted provider and measured baseline. The memory source `/proc/<pid>/status` needs a Windows adaptation on this machine.
8. B-09 to B-14 CLI launcher, kernel process, local socket backend, thin TUI client, memory budgets, and terminal cleanup and remote auth plan.
9. WS-C thin ontology follows WS-B. Core and code-workspace packs, constraint engine feeding the policy gate, claims and evidence, ledger-derived report.
10. WS-D efficiency, WS-E trust and context, WS-F plan only for S3 to S8.

## How to resume

- Branch `refactor/stack-grounding`. Never work on `main`.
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

- `bun test packages/core/src/protocols/session.test.ts` -> 4 pass, 0 fail, 32 assertions.
- `bun test packages/core/src/protocols/execution.test.ts` -> 5 pass, 0 fail, 9 assertions.
- `bun run check` -> no type errors across 325 files, then `check:scripts` passes.
- `bun run scripts/verify-stack.ts` -> `verify-stack: OK (manifest matches reality)`.
- `bun run boundaries` -> `boundaries ok`.
- `bun run docs:check` -> generated files ok, 3 pass, 0 fail.
