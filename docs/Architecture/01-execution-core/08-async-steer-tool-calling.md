# Async tool calling and steering

Status: proposed design, not implemented. This file defines the target
semantics so slices can be built one at a time without inventing them
mid-turn.

## Problem

Today a tool call blocks the turn: dispatch, wait, append result,
repeat. Long operations (big searches, test runs, builds) stall the
whole run, and the user cannot redirect a run that is visibly going
the wrong way without aborting it and losing the thread.

## Async tool calls

A call returns a handle immediately and completes later as events:

- `tool.queued` — accepted by the scheduler, waiting for a slot.
- `tool.started` — running, with partial-output events while it works.
- `tool.completed` / `tool.failed` — terminal, carrying the result or
  the typed error (Part 1, limits/errors file).
- `tool.cancelled` — stopped by user, budget, or policy; never silent.

Each request carries an idempotency key. Retrying a dispatch with the
same key returns the same handle instead of running the tool twice —
this is what makes reconnect/replay (Part 2, socket file) safe.

### Concurrency classes

The scheduler admits calls by class, declared per tool:

- `read-only` — parallel freely (reads, searches, lists).
- `disjoint-write` — parallel only when entity sets do not overlap
  (Part 3 world model supplies the entity ids).
- `serial` — one at a time per entity, and globally for shell-class
  work unless the host opts otherwise.

Class is a scheduling input to the policy gate, never a bypass: every
call still earns its allowing decision before it queues.

### Limits that carry over

Timeouts, output caps, and process-group kill still apply per call.
A queued call that is cancelled before starting must never start.
Backpressure: when the queue is full the model gets a typed
"try again later" result it can reason about, not a hang.

## Steering

Steering is user redirection mid-run without aborting the session:

- The user sends a steer message (new instruction, priority change,
  "stop that, do this instead") through the client's control channel.
- Steering applies only at safe points: between turns, or between
  tool calls — never mid-tool-round, so history grouping stays valid.
- A steer can cancel a running call (handle cancel), reprioritize
  queued calls, or append context the next turn must honour.
- Approvals already granted are not widened by steering; a steer that
  needs new authority goes through the normal approval path.
- Every steer is ledgered with provenance (Part 3): who steered, when,
  what it superseded.

## API sketch (target shape)

Request: call id, idempotency key, tool name, arguments, concurrency
class, timeout, priority. Handle: `cancel()`, `steer(message)`,
event subscription. Events mirror session-protocol naming so Part 2
surfaces render progress without a second channel. The kernel state
machine (Part 2) gains a `steering` marker on the running phase; it
holds no logic of its own.

## Slice order

1. Types and events only, with conformance fixtures.
2. Scheduler with concurrency classes over synchronous tools.
3. Cancellation propagation into running calls.
4. Steer mailbox applied at safe points, ledgered.
5. Client protocol: progress rendering and steer controls.
6. Fault injection: cancel storms, duplicate dispatch, steer during
   tool round must be deferred, never applied mid-round.

## Proof obligations

No tool runs twice under one idempotency key; cancelling a queued call
means it never starts; a steer during a tool round lands before the
next turn and is visible in the ledger; budgets still trip per call.
