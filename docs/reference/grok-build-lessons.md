# Lessons from the grok-build reference source

`C:\Users\martian_\Documents\grok-build` is an Apache-2.0 Rust coding-agent codebase. It was studied on 2026-12-05 as a teacher for our TypeScript framework. No source was copied. Ideas are reimplemented in our own types and tests.

## What it confirms about our decisions

- JSON-RPC 2.0 framing is a real choice, not a paper exercise. `crates/common/xai-tool-protocol/src/envelope.rs:110-173` types requests, notifications and responses and enforces exactly one of `result` or `error`. Our `packages/core/src/protocols/session.ts` and `schema.ts` follow the same rule.
- `PROTOCOL_VERSION = "1.0.0"` bumped only for incompatible changes matches our ADR. See `crates/common/xai-tool-protocol/src/handshake.rs:7-10`.
- One fail-closed gate before every mutating tool is the safety shape. See `crates/codegen/xai-grok-workspace/src/permission/hub_gate.rs:1-5,315-323,368-375`. Our `createExecutionRequest` in `execution.ts` refuses a request without an allowing decision; the full hub gate is still to be built in WS-A and WS-C.
- Session transcripts are append-only JSONL with typed replay. See `crates/codegen/xai-grok-shell/src/session/storage/replay.rs:60-130`. Our golden transcript fixture at `evals/fixtures/session-v1.jsonl` is the first small step toward that.

## Eight transferable ideas, in priority order

1. **Discriminated turn outcomes.** `Completed | Cancelled | MaxTurnsReached | StationarityEnded` beats boolean stop flags. `crates/codegen/xai-grok-shell/src/session/acp_session_impl/types.rs:93-114`. Apply in WS-A when adding loop limits.
2. **Two loop breakers.** A hard turn count plus an identical-action streak detector. `turn.rs:2705-2719,2750-2788,3852-3864`. Apply in slice A-09.
3. **One fail-closed policy gate.** Deny undecodable calls, missing transports and rejects. Only an explicit read-only allowlist skips. `hub_gate.rs:315-323,368-375`. Apply in A-01 and C-03.
4. **Stable string error codes beside numeric transport codes.** `crates/common/xai-tool-protocol/src/error_codes.rs:1-60`. Apply to our typed error taxonomy in A-15.
5. **Branded wire ids parsed at the boundary.** Session, tool and call ids as distinct validated types. `crates/common/xai-tool-protocol/src/ids.rs:1-7,42-65`. Apply to the protocol types after the base interface is stable.
6. **Capability list in the handshake.** Supported versions and optional methods so clients gate per call instead of probing. `handshake.rs:37-51` and `capabilities.rs:7-51`. Apply in B-04 follow-up.
7. **Pure compaction behind injected seams.** Token counter and sampler as parameters; snap the split so tool requests and results stay together. `crates/common/xai-grok-compaction/src/lib.rs:1-24`, `src/select.rs:60-119`. Apply in D-05.
8. **Scripted provider with teardown invariants.** Script conversations per turn; express latency, refusal, stream failure and repetition as data that does not advance the script; fail on unserved scripts at drop. `crates/codegen/xai-grok-test-support/README.md:33-35,58,62`. Apply in A-12 fault injection and A-13 invariant suite.

## License constraint

First-party grok-build code is Apache License 2.0, copyright SpaceXAI (`LICENSE:1-8,69-90`). Ideas and architecture may be reimplemented. Copying source creates a derivative work with the attribution, notice and change-notice obligations in `LICENSE:92-131`. This is a reading of the license text, not legal advice. Do not paste Rust code into this repository.

## Status

Ideas 1 through 8 are recorded for the relevant slices. None has been implemented by this reference study. The framework slices B-01 to B-08 were completed before this study and were not changed by it.
