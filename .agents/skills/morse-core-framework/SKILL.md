---
name: morse-core-framework
description: Use when you change core ports, session or execution protocols, the policy enforcement point, kernel state, ontology world model, capabilities, sandbox policy, prompt assembly, skill selection, runtime confinement, verify ledger, or run events. Covers the framework contracts hosts build on.
---

# morse core framework

Read `packages/core/README.md` first.
Read the README in the subfolder you will edit.
Types are the contract here.
Most bugs in this area are shape bugs, not logic bugs.

## Ports first

Ports live in `packages/core/src/ports`.
Core defines interfaces.
Hosts and adapters implement them.
`Deps` in `packages/core/src/agent/types.ts` lists the slots.

Required slots are model, credentials, models, fs, shell, shellKind, approval, tools, and instructions.
Optional slots are capabilities, sandbox, worldModel, and sessionStore.

Rules that save time.

- Keep `TurnRequest` provider neutral.
  It carries history, slug, effort, summaries flag, tool schemas, instructions, cache key, bearer, account, routing, signal, and delta callback.
  It carries no wire fields.
- `ModelProvider.streamTurn` returns text, calls, continuation, and usage.
  Delta text also streams through the callback during the call.
- `ModelCatalog.list` returns `ModelInfo` values with context window, auto compact limit, base instructions, reasoning levels, priority, and API support flag.
- A host without a capability returns an unavailable tool result.
  It does not throw at import time.
- Add optional capability as a new optional field.
  Do not quietly make a required field optional.

## Session protocol

Types live in `packages/core/src/protocols/session.ts`.
Exports include `PROTOCOL_VERSION`, `SESSION_METHODS`, `isSessionMethod`, `isSessionEvent`, `SessionRequest`, `SessionResponse`, `SessionEvent`, `SessionProfile`, `HandshakeResult`, and `HandshakeRejection`.

Framing rules come from `docs/adr/0001-session-protocol.md`.

- Outer envelope is JSON-RPC 2.0.
- Objects travel as newline-delimited JSON.
- Method names that start with `rpc.` are reserved.
- App protocol version sits in the handshake result.
  It does not sit in the `jsonrpc` member.
- Version compare uses SemVer rules.
  The runtime helper is `Bun.semver.satisfies`.
- Payload validation lives in `schema.ts` at the boundary only.
- Internal code trusts types after validation.

Method names are a promise to peers.
Renaming a method or an event field breaks golden transcripts.
Update `evals/fixtures/session-v1.jsonl` only for an intended shape change.
Error codes -32700 to -32000 keep JSON-RPC meaning.
Application errors live outside that range.

## Execution protocol and policy gate

Framing lives in `packages/core/src/protocols/execution.ts`.
Exports include `PEP_STEPS`, `ExecutionAction`, `PolicyDecision`, `ExecutionRequest`, `createExecutionRequest`, `CheckpointRef`, `ExecutionObservation`, `VerificationOutcome`, and `ExecutionResult`.

Decision types live in `packages/core/src/policy`.
`PolicyEnforcementPoint` evaluates an input.
`dispatch` returns an execution request only on an allowing decision.
No decision means no dispatch.
Read receipts, capability grants, and sandbox checks feed the decision.
They are inputs, not extra gates.

Trap to avoid.
Do not add a second gate beside the policy point.
Two gates drift.
Route new checks through the policy point or through dispatch inputs.

`createExecutionRequest` refuses a request with no allowing decision.
Keep that refusal.
Mutating work without a decision must fail closed.

## Kernel

The kernel lives in `packages/core/src/kernel`.
It is a small state machine for run state.
Phases include running and awaiting tool states.
The agent reads kernel phase for its busy guard.
Hosts observe transitions through kernel events.

Keep IO out of the kernel.
It validates transitions and holds state.
The agent loop does work.
A new phase changes host assumptions.
Update hosts and tests in the same change.

## Ontology and trust

The world model lives in `packages/core/src/ontology`.
Entities, relations, provenance, and trust labels live there.
`projectWorldModel` turns model state into prompt text under a budget.
`canActAsInstruction` decides whether a span may act as instruction.

Trust rules are safety rules.

- `tool-data` spans cannot act as instructions.
- `external` spans cannot act as instructions.
- Projection budget is capped by the caller.
  The agent asks for a small allowance of the context budget.
- Entity ids come from `ids.ts` helpers.
  Do not hand-build id strings.

With a world model present, edits require a fresh read receipt.
That gate sits in tool dispatch.
This folder owns data and projection.
Dispatch owns timing.

## Capabilities

Capabilities live in `packages/core/src/capabilities`.
Hosts build a registry with grants.
`toolGrants` in `packages/core/src/compose.ts` builds grants from tool names.
Dispatch checks grants before a tool runs.
Absent registry means no gate.
Present registry with no grant means unavailable result.

Grants are per agent.
Do not store them in module state.
Module state leaks grants between agents in one process.
Hosts compose grants fresh in `composeCli` and `composeServer` paths.

## Sandbox

Sandbox types live in `packages/core/src/sandbox`.
`OPEN_POLICY` allows all.
`checkPath`, `checkCommand`, `checkNetwork`, and `checkLimits` evaluate policy.
File tools pass policy into `resolveInside`.
The local runner receives policy from host composition.

Policy types alone create no jail.
A jail exists only when an adapter enforces it.
Name the enforcing adapter in docs.
Base instructions still state nothing is sandboxed by default.
Do not soften that line unless enforcement lands for every host.

## Prompt and skills

Prompt assembly lives in `packages/core/src/prompt`.
Sections are typed.
Order comes from `orderedSections`.
Skill parsing and selection live in `packages/core/src/skills`.
Hosts supply skill files.
Core parses frontmatter, registers skills by id, and selects prompt text.

Selection must stay deterministic.
Same inputs, same order, same text.
Skill text enters instructions in the agent loop.
World model projection enters the same way.
Read `ensureReady` and `refreshProjection` in `agent.ts` before you change joining.

## Runtime confinement

Runtime wrappers live in `packages/core/src/runtime`.
New core OS access goes through this gate.
The gate applies sandbox policy before work.
Do not import `node:fs` or `node:child_process` in new core files outside the known exception areas.
Path resolution and file watch carry known exceptions.
Copy those patterns only with a reason in the change.

## Verify ledger

Claim and evidence records live in `packages/core/src/verify`.
`recordClaim`, `recordEvidence`, and `recordMutation` append facts.
`resolveClaims` and `completionStatus` produce verified, refuted, or unverified.
No evidence means unverified.
Failed evidence means refuted.
Never resolve missing evidence to verified.

The agent loop wires acceptance criteria to tool evidence.
Read that wiring before you change ledger rules.
Host docs must not claim completion from model text alone.

## Scripted provider

Test provider lives in `packages/core/src/providers`.
Scripted turns are data.
Refusal, latency, stream failure, and repetition are turn fields.
They must not advance the script.
An unserved script at drop fails the test.
Keep that invariant.
Loop tests depend on it to catch extra model calls.

## Tests to run

```
bun test packages/core/src/protocols
bun test packages/core/src/policy
bun test packages/core/src/kernel
bun test packages/core/src/ontology
bun test packages/core/src/capabilities
bun test packages/core/src/sandbox
bun test packages/core/src/verify
bun test evals/golden-transcripts.test.ts
bun test evals/surface-conformance.test.ts
bun run check
bun run boundaries
```
