# 03 - Agent framework roadmap

Each workstream below starts from verified evidence in `Temp\00-framework-gap-report.md`,
states the 100x target, and ends with acceptance criteria. Tags: `FOUNDATION`, `GAP`,
`TARGET`, `HORIZON`.

---

## A1 - Kernel host and session lifecycle

**Current (`GAP`)**: `packages/core/src/kernel/process.ts:11-28` never calls the injected
`runTurn`; `start()` only stores a session id. The TUI and CLI run the agent in-process.

**100x target (`TARGET`)**: a kernel host that owns many sessions, runs turns on a queue,
survives client disconnect, supports reattach, idles out, and recovers from a crash by
replaying the journal.

```ts
interface KernelHost {
  createSession(opts): Promise<SessionInfo>;
  attach(endpoint): SessionEndpoint;
  runTurn(sessionId, input): Promise<TurnResult>;
  listSessions(): SessionInfo[];
  closeSession(id): Promise<void>;
  drain(): Promise<void>;
}
```

Design:

- One writer per session; turns serialized per session, parallel across sessions.
- Event log append is the commit point; projections are derived.
- Lease-based idle eviction, never evicting a session with an open run or client lease.
- Crash recovery: reopen journal, verify last seq, mark interrupted turn as `crashed`,
  emit a recovery event.

**Acceptance**: a session runs a turn, the client disconnects mid-stream, a second client
reattaches and receives exact replay; a killed host restarts and resumes; 100 sessions
run concurrently without cross-talk. Tests: `kernel/process.test.ts` rewritten,
`kernel/session-host.test.ts` new.

**Depends**: A2 (policy), P1 (event stream). **Blocks**: A5, A6, C1-C4.

---

## A2 - One policy gate, always present

**Current (`GAP`)**: `ctx.pep` is optional (`agent/types.ts:85,125`); no host supplies it;
`rogue-adapter.test.ts:100-111` asserts a tool runs ungated without one.

**100x target (`TARGET`)**: every host constructs a `PolicyEnforcementPoint` from the
session grant, the workspace sandbox, the ontology constraints, and the negotiated
`policyCeiling`. There is no production path without a gate.

Design:

- `pep` becomes required in `AgentConfig` (compile-time), with an explicit
  `allowAllForTests()` only under a test-only export.
- Constraint packs compile into cheap predicates; the gate evaluates capability,
  sandbox, ontology constraints, and approval in one place.
- Decisions are recorded as `policy_decision` events with reason codes, so replay can
  explain any denial.
- The negotiated ceiling narrows, never widens, the host grant.

**Acceptance**: every app composes a gate; removing it fails typecheck; a denied action
emits an event and never reaches the tool; constraint packs change behavior in a live
dispatch path.

**Depends**: none. **Blocks**: A1, A3, A8, M2.

---

## A3 - Acceptance criteria, completion gating, and the ledger

**Current (`GAP`)**: `RunResult.verification` has zero consumers (`agent.ts:341-356`); no
host passes `acceptance`; claims are not persisted; provenance is not recorded by the loop.

**100x target (`TARGET`)**: a run cannot claim completion while a required acceptance
criterion is unresolved. The ledger is persisted in the session stream, replayed, and
reported.

Design:

- `AcceptanceCriterion { id, text, required, check?: ToolCheck }`.
- Hosts derive criteria from the user request, the plan, or a policy pack.
- The loop records claims and evidence with provenance (model, tool, file hash, test).
- Resolution: supported / refuted / stale / unsupported. Unsupported required criteria
  force another turn or a visible failure, never a silent `end_turn`.
- The ledger is an event type, so report and replay consume the same source.

**Acceptance**: unverified completion is impossible for required criteria; `verify/report`
renders a real session; `verify/replay` re-derives resolutions and diffs them; a tampered
journal fails replay.

**Depends**: A2, A4, P1. **Blocks**: C4 (client surfaces show verification), E4 (evals).

---

## A4 - Tools: output caps, checkpoints, and serialization

**Current (`GAP`)**: `capToolOutput` has no production call site and no expand tool;
adapter/plugin tools get no checkpoint; `RunJournal.mutation` is unwired and per-run.

**100x target (`TARGET`)**:

- Every tool result passes through a cap with a stable handle; an `expand` tool fetches the
  full output on demand, scoped to the session.
- Every mutating tool takes a checkpoint, including adapter and MCP tools, via a
  `Checkpointable` wrapper at dispatch.
- Per-entity mutation serialization is a kernel service keyed by entity id, shared across
  runs, not a per-run field.

**Acceptance**: a 10 MB tool result never enters context unbounded; expand returns the
exact bytes; two concurrent runs editing the same file serialize and both roll back
correctly; adapter tools checkpoint.

**Depends**: A1 (for cross-run serialization). **Blocks**: A3 (evidence hashes).

---

## A5 - Async tools, handles, and steering

**Current (`GAP`)**: `protocols/async-tool.ts` is types and validation only. No scheduler,
handles, idempotency store, or steer mailbox.

**100x target (`TARGET`)**:

- Concurrency classes per tool (`fast`, `io`, `slow`, `exclusive`).
- A handle is a durable reference: `{ id, tool, state, startedAt, resultRef }`.
- Idempotency keys prevent duplicate side effects on retry.
- Steering is a mailbox the loop drains at safe points; each steer is ledgered.
- Queued calls can be cancelled before start or after with a cooperative abort.

```ts
interface ToolScheduler {
  submit(call: ToolCall, cls: ConcurrencyClass): ToolHandle;
  cancel(handle: ToolHandle, reason): Promise<void>;
  steer(sessionId, message: SteerMessage): void;
  drain(sessionId): Promise<ToolResult[]>;
}
```

**Acceptance**: 32 concurrent IO calls with bounded parallelism; a slow call does not
block fast tools; steering lands at safe points and is visible in replay; duplicate
submission with the same idempotency key runs once.

**Depends**: A1, P1. **Blocks**: A6.

---

## A6 - Subagents as linked sessions

**Current (`GAP`)**: `agent/subagent-spec.ts` has presets and grant intersection; no spawn
tool, no child-session runtime.

**100x target (`TARGET`)**:

- Spawn is an async tool that creates a child session linked to the parent.
- Effective grants = parent ceiling ∩ spec grants ∩ policy.
- Depth and fan-out budgets are enforced at spawn.
- Results aggregate under the parent's verification: a child's unsupported claim cannot
  become a parent's supported one.
- Child sessions are visible, cancellable, and replayable.

**Acceptance**: a parent spawns three children with different narrow grants; a child
cannot exceed the parent; cancelling the parent cancels children; aggregation preserves
claim provenance; depth 3 and fan-out 8 are enforced.

**Depends**: A5, P3 (links). **Blocks**: mesh delegation (T4).

---

## A7 - Memory, ontology, and compaction

**Current (`GAP` mixed)**: world model, projection, sanitizer, pack data, constraints,
ledger resolution, replay diff, and latency attribution are real but unwired. Missing:
pack loader, text-span ingestion, message-span classifier, structural prompt split,
compaction retention, token attribution, ledger persistence.

**100x target (`TARGET`)**:

- `PackLoader` resolves `extends`, composes core + workspace + org packs, and validates
  with the pack quality gate.
- Prompt assembly is structural: separate sections for instructions, memory projection,
  evidence, and untrusted data. Trust labels are per section, not a string prefix.
- Span ingestion turns free text into typed spans (`text`, `note`, `payload`), and a
  message-span classifier labels chat history before projection.
- Compaction protects goal, acceptance criteria, plan, entities, and open claims; summary
  usage is tagged with `purpose: "compaction"`.
- Usage carries `purpose`, `turnIndex`, and `model`, enabling per-purpose attribution.

**Acceptance**: a pack with `extends` loads and validates; the three blocked injection
cases pass; a compacted session still answers "what is the goal" and "what is unproven";
attribution reports tokens and latency by purpose.

**Depends**: A2. **Blocks**: routing A9, ontology A/B.

---

## A8 - Scoped, expiring approvals

**Current (`GAP`)**: `createScopedApprovals` exists (`agent/approval.ts:276-340`) but the
CLI uses a permanent `Set<string>` and never writes the ledger.

**100x target (`TARGET`)**: approvals have scope (`once`, `pattern`, `session`, `time`),
expiry, a decision maker, and a ledger reference. The CLI and TUI share the store. A grant
can be revoked from any attached client.

**Acceptance**: approving a pattern for 1 hour allows the pattern and then denies; the
decision appears in replay; revocation from a second client takes effect immediately.

**Depends**: A2, A3, P1.

---

## A9 - Routing and efficiency

**Current (`HORIZON` / in flight)**: an untracked shadow router exists; no production
routing policy; ontology A/B not started.

**100x target (`TARGET`)**:

- A router chooses model by role (planner, coder, reviewer, summarizer), task class, cost,
  latency, and capability requirements.
- Shadow mode evaluates an alternative route without affecting the run, and records the
  comparison.
- Fallback chains handle provider errors and quota.
- An ontology on/off experiment with pre-registered kill criteria measures whether the
  memory layer actually helps.

**Acceptance**: routing decisions are events; shadow comparisons are replayable; an A/B
report exists with a verdict, positive or negative.

**Depends**: A7, E4.

---

## A10 - Lazy capability catalog

**Current (`HORIZON`)**: `capabilities/` has ids and a registry; no lazy catalog.

**100x target**: tools, skills, and models are catalog entries with metadata, loaded on
demand. A session sees only the capabilities in its ceiling. Catalog loading is a host
concern; the kernel receives a resolved catalog.

**Acceptance**: a 500-entry catalog costs no startup time; a session cannot see a
capability outside its ceiling; catalog changes hot-reload without restart.

**Depends**: A2.

---

## A11 - Journal, replay, and session records

**Current (`GAP`)**: `events/journal.ts` is a write-only sink; no reader; the CLI replay
re-renders events but does not resolve claims.

**100x target**: a journal reader/writer pair, a session replay driver that folds journal
plus ledger, a diff report, and golden session fixtures. Replay is the debugging tool for
every other workstream.

**Acceptance**: replaying a recorded session reproduces the final state hash; a corrupted
event fails with the exact sequence; the report shows claims, tools, files, and usage.

**Depends**: A1, A3, P1.

---

## A12 - Adapters and provider breadth

**Current (`FOUNDATION` mostly)**: Codex and local adapters are done; connect has gaps in
wire-encoder tests, hybrid fallback, and DB upgrades.

**100x target (`HORIZON`)**: provider adapters are plug-ins behind one `ModelPort`:
Codex, OpenAI-compatible, Anthropic, Gemini, local (Ollama/llama.cpp), and MCP tool
servers. Each ships a conformance fixture so the kernel sees identical behavior.

**Acceptance**: every adapter passes the shared provider conformance suite; a provider
failure falls back according to routing; no adapter-specific branch leaks into the loop.

**Depends**: A9.

---

## A13 - Fault injection and invariants

**Current (in flight)**: `evals/fault-injection.ts` is modified; 13 invariants are
registered; the five-run smoke evidence is only an untracked log.

**100x target**: fault kinds are a matrix (provider stall, partial SSE, tool crash, disk
full, socket drop, replay gap, clock jump, OOM), each with an invariant and a reproducible
run. Evidence is committed, not logged locally.

**Acceptance**: every invariant has a failing-before/passing-after test; five repeated
runs are stable; a CI job runs the matrix.

**Depends**: A1, A11.
