# Lessons from the grok-build reference source

The folder `C:\Users\martian_\Documents\grok-build` holds an Apache-2.0 Rust coding agent.
That codebase was studied on 2026-12-05.
The study informed this TypeScript framework.
No source was copied.
Ideas were reimplemented in local types and tests.

## What it confirms about our decisions

- JSON-RPC 2.0 framing is a worked choice, not a paper exercise. The file `crates/common/xai-tool-protocol/src/envelope.rs` at lines 110 to 173 types requests, notifications, and responses. It enforces exactly one of `result` or `error`. Our files `packages/core/src/protocols/session.ts` and `packages/core/src/protocols/schema.ts` follow the same rule.
- `PROTOCOL_VERSION = "1.0.0"` changes only for incompatible changes. That rule matches our ADR. See `crates/common/xai-tool-protocol/src/handshake.rs` at lines 7 to 10.
- One fail-closed gate sits before every mutating tool. That gate is the safety shape. See `crates/codegen/xai-grok-workspace/src/permission/hub_gate.rs` at lines 1 to 5, 315 to 323, and 368 to 375. Our `createExecutionRequest` in `execution.ts` refuses a request with no allowing decision. The full hub gate is still to be built in WS-A and WS-C.
- Session transcripts are append-only JSONL with typed replay. See `crates/codegen/xai-grok-shell/src/session/storage/replay.rs` at lines 60 to 130. Our golden transcript fixture at `evals/fixtures/session-v1.jsonl` is the first small step toward that shape.

## Eight transferable ideas, in priority order

1. **Discriminated turn outcomes.** The values `Completed`, `Cancelled`, `MaxTurnsReached`, and `StationarityEnded` beat boolean stop flags. See `crates/codegen/xai-grok-shell/src/session/acp_session_impl/types.rs` at lines 93 to 114. Apply in WS-A when loop limits land.
2. **Two loop breakers.** Use a hard turn count. Add an identical-action streak detector. See `turn.rs` at lines 2705 to 2719 and 2750 to 2788. Apply in slice A-09.
3. **One fail-closed policy gate.** Deny undecodable calls. Deny missing transport. Deny rejects. Only an explicit read-only allowlist skips the gate. See `hub_gate.rs` at lines 315 to 323 and 368 to 375. Apply in A-01 and C-03.
4. **Stable string error codes beside numeric transport codes.** See `crates/common/xai-tool-protocol/src/error_codes.rs` at lines 1 to 60. Apply to our typed error taxonomy in A-15.
5. **Branded wire ids parsed at the boundary.** Session, tool, and call ids are distinct validated types. See `crates/common/xai-tool-protocol/src/ids.rs` at lines 1 to 7 and 42 to 65. Apply to protocol types after the base interface is stable.
6. **Capability list in the handshake.** The handshake lists supported versions and optional methods. Clients gate per call instead of probing. See `handshake.rs` at lines 37 to 51 and `capabilities.rs` at lines 7 to 51. Apply in the B-04 follow-up.
7. **Pure compaction behind injected seams.** Token counter and sampler are parameters. The split snaps so tool requests and results stay together. See `crates/common/xai-grok-compaction/src/lib.rs` at lines 1 to 24 and `src/select.rs` at lines 60 to 119. Apply in D-05.
8. **Scripted provider with teardown invariants.** Script one conversation per turn. Express latency, refusal, stream failure, and repetition as data. That data must not advance the script. Fail on unserved scripts at drop. See `crates/codegen/xai-grok-test-support/README.md` at lines 33 to 35 and 58 and 62. Apply in A-12 fault injection and A-13 invariant suite.

## License constraint

First-party grok-build code is Apache License 2.0.
Copyright is SpaceXAI.
See `LICENSE` at lines 1 to 8 and 69 to 90.
Ideas and architecture may be reimplemented.
Copying source creates a derivative work.
Derivative work carries attribution, notice, and change-notice duties from `LICENSE` at lines 92 to 131.
This paragraph reads the license text.
It is not legal advice.
Do not paste Rust code into this repository.

## Status

Ideas 1 through 8 are recorded for the relevant slices.
None has been implemented by this reference study.
The framework slices B-01 to B-08 were completed before this study.
This study did not change them.
