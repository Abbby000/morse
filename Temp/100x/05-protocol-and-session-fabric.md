# 05 - Protocol and session fabric

The protocol is the contract between the agent framework and every client. It is
transport-agnostic JSON-RPC 2.0, framed as NDJSON over a stream or mapped onto HTTP/SSE/WS.

## Versioning and handshake

- `PROTOCOL_VERSION` is semver (`packages/core/src/protocols/session.ts:8`).
- A handshake exchanges `SessionProfile { protocolVersion, approve, policyCeiling }` and
  returns `HandshakeResult { accepted, profile }` or a rejection with a code.
- Capabilities are additive flags announced by the host and the client. A client renders
  what it supports and hides the rest. It never infers support from the version.
- The negotiated `policyCeiling` (`read-only | propose | apply | autonomous`) narrows the
  session grant. It is enforced by the policy gate, not the client.
- Journals record the protocol version so replay can migrate old events.

## Session methods

The 12 commands are already named in `session.ts:11-24`. Each gets a typed params/result
schema, a handler, and conformance tests.

| Method               | Purpose                                                        | Notes                                                 |
| -------------------- | -------------------------------------------------------------- | ----------------------------------------------------- |
| `session.create`     | Create a session from cwd, model config, grants, profile.      | Returns `SessionInfo` with id and initial seq.        |
| `session.resume`     | Attach to an existing session from a sequence.                 | Returns info plus replay stream from `lastSeq`.       |
| `session.fork`       | Branch a session at a turn or seq.                             | Explicit fork; links are the non-copying alternative. |
| `session.list`       | List sessions visible to this token/user.                      | Paged; includes status and title.                     |
| `turn.submit`        | Submit user input for a turn.                                  | Rejects if a run is active unless steer is supported. |
| `turn.interrupt`     | Cancel the active run.                                         | Cooperative abort, then hard deadline.                |
| `approval.respond`   | Allow/deny an approval request.                                | Idempotent by request id; records scope.              |
| `mode.set`           | Change interaction mode or approval policy within the ceiling. | Cannot widen the grant.                               |
| `world.query`        | Query the session world model.                                 | Projection under a caller budget.                     |
| `ledger.get`         | Read claims, evidence, and resolutions.                        | The persisted ledger, not a recomputation.            |
| `checkpoint.restore` | Restore a mutation or session checkpoint.                      | Requires `checkpoint:restore` capability.             |
| `capabilities.list`  | List tools, models, skills, and surface flags.                 | Filtered by the session ceiling.                      |

Error model: JSON-RPC codes plus a typed `MorseError` payload (`kind`, `userMessage`,
`modelMessage`, `retryable`). A client renders `userMessage`; the model sees
`modelMessage`; telemetry sees `kind`.

## Event envelope and taxonomy

```ts
type SessionEvent = {
  seq: number; // monotonic per session, gap-free
  sessionId: string;
  turnId?: string;
  itemId?: string;
  ts: string;
  type: SessionEventType;
  data?: Record<string, unknown>;
};
```

Event families:

```
session.*     created | resumed | closed | crashed | recovered
turn.*        started | finished | interrupted | failed
message.*     user | assistant | delta | final
tool.*        call | started | progress | result | error | handle
approval.*    requested | resolved | revoked | expired
policy.*      decision | denial | ceiling-changed
checkpoint.*  created | restored | pruned
claim.*       recorded | resolved | stale
evidence.*    recorded
compaction.*  planned | applied
usage.*       recorded
link.*        created | presence | revoked | delegated
steer.*       queued | applied | dropped
```

Rules:

- `seq` is assigned by the session writer, never by a client.
- Unknown event types must render as a placeholder, never crash.
- Deltas are coalesced for transport but preserved in the journal.
- Every event that changes state has a matching journal record.

## Sequencing, ack, replay, and backpressure

- Each client tracks `lastSeq`; `subscribe(fromSeq)` replays from the journal and then
  streams live events.
- At-least-once delivery with idempotent rendering: a duplicate seq is dropped.
- A gap triggers a replay request; a client never guesses.
- Snapshot plus deltas: a client may start from a state snapshot at seq N and replay
  from N. `snapshot(N) + deltas(N+1..M) == full replay(M)` is a test.
- Backpressure: the host buffers per client with a high-water mark; a slow client is
  disconnected with a resumable error rather than blocking the kernel.
- Compaction of the journal is by checkpoint: events before the last checkpoint may be
  pruned only when a snapshot exists.

## Execution protocol: the ten-step PEP

`PEP_STEPS` (`execution.ts:8-19`) becomes a real pipeline. Each step produces an artifact
that is recorded.

| Step                    | Artifact                    | Failure behavior                      |
| ----------------------- | --------------------------- | ------------------------------------- |
| schema-validation       | validated action            | typed validation error                |
| entity-resolution       | resolved paths/entities     | unresolved entity error               |
| precondition-check      | receipts, hashes            | stale-read error                      |
| constraint-evaluation   | matched constraints         | denial with reasons                   |
| policy-decision         | `PolicyDecision`            | denial event                          |
| approval-roundtrip      | approval id or cached grant | pending request                       |
| checkpoint-before-write | checkpoint ref              | no write without one                  |
| sandboxed-execute       | observation                 | tool error, sandbox refusal           |
| record-observation      | evidence record             | observation persisted even on failure |
| post-conditions         | verification outcome        | refuted/stale result                  |

`createExecutionRequest` already guarantees no request without an allowing decision. The
runtime must call every step, not just the first and last. A test asserts the step order
from the recorded artifacts.

## Transports and framing

| Transport          | Framing                    | Use                             |
| ------------------ | -------------------------- | ------------------------------- |
| In-process         | direct calls               | embed SDK, tests                |
| Pipe / Unix socket | NDJSON                     | local kernel                    |
| HTTP               | request/response JSON      | server commands                 |
| SSE                | `id:` = seq, `data:` event | server events                   |
| WebSocket          | JSON frames                | steer, approvals, bidirectional |

Every transport implements the same `SessionEndpoint`. Transport tests use one shared
suite so a bug cannot hide in one adapter.

## Kernel process lifecycle

```
spawn -> handshake -> ready -> attach* -> draining -> stopped
                        |  ^
                        v  |
                     idle-evict
                        |
                     crashed -> recover -> ready
```

- Spawn: acquire lock file, bind socket/pipe, write endpoint info.
- Handshake: protocol version, capabilities, auth token.
- Attach/detach: reference-counted client leases; sessions outlive clients.
- Idle eviction: no clients and no active runs for a lease period.
- Crash recovery: replay journal, mark in-flight turn crashed, emit recovery event.
- Upgrade: a new kernel starts on a new socket; old clients drain or reconnect.

## Session links

| Mode       | Grants           | Semantics                                             |
| ---------- | ---------------- | ----------------------------------------------------- |
| `tap`      | read stream only | Observe another session's events.                     |
| `borrow`   | read memory      | Query another session's world model under a budget.   |
| `delegate` | narrowed execute | Create a child session that does work for the parent. |

Each link has an id, a grant set, presence, and a revocation timestamp. Revocation is
immediate and emits `link.revoked`. Delegated results carry claim provenance back to the
parent; a child cannot upgrade a claim.

## Security model

- Tokens carry scopes: `session:read`, `session:write`, `approval:decide`, `admin`.
- Loopback binds by default; remote requires TLS and an explicit host allowlist.
- Origin checks apply to browser transports.
- The capability ceiling is negotiated and enforced kernel-side.
- Tool calls cross a typed boundary; the tool bridge (Topology D) checks capability on
  both sides and returns hashes, not ambient authority.
- Secrets never enter events; redaction is a protocol rule with a test fixture.

## Protocol SLOs

- No sequence gaps under normal operation; duplicates allowed only on reconnect.
- Resume from any seq in under 100 ms for a 1M-event session (indexed journal).
- Event delivery ordering is per session, never global.
- A protocol error never terminates the session; it terminates the request.
- Every method is idempotent or explicitly documented as not (`turn.submit` is not;
  `approval.respond` is).

## Migration from core protocols

1. Move `packages/core/src/protocols/*` into `packages/protocol` with no behavior change.
2. Re-export from core during the move.
3. Migrate core, connect, server, and cli imports.
4. Delete the shim in the same wave.
5. Add the typed event union and method schemas in `@morse/protocol`, with tests.
