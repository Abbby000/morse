# Session links: borrowing streams, data, and work — not forking

Status: proposed design, not implemented. Defines how one session uses
another session's live stream, data, and labour without copying it.

## Why not fork

Forking clones a session: new identity, copied history, divergent
state, and an expensive question nobody can answer later — which copy
was authoritative? Links avoid the clone entirely. The source session
stays canonical; the linking session holds references and a
subscription. Revoke the link and access ends instantly, which a forked
copy can never offer.

## What a link can carry

1. **Stream tap (observe).** Subscribe to another session's events from
   a sequence number, optionally filtered (tool calls only, approvals
   only, one run). Replay-then-live uses the socket resume rule from
   Part 2, so a late tap still catches up without gaps.
2. **Data borrowing.** Reference specific artifacts instead of copying
   them: checkpoint refs, produced files by content hash, ledger
   claims, context spans. Borrowed spans arrive trust-labelled
   `external` with source-session provenance (Part 3) — they can inform
   the borrowing session, never instruct it automatically.
3. **Work delegation.** Hand the linked session a work packet: goal,
   acceptance criteria, input references, budget, and write scope. It
   executes under its own policy gate; completion events and result
   artifacts flow back and are ledgered in both sessions.
4. **Shared workspace presence.** Both sessions work the same entities
   under Part 1's per-entity serialization and checkpoint rules, with
   presence shown ("session B is editing this file") so humans and
   models avoid collisions.

## Starting and watching sessions through a link

A link is not passive. With the contributor role or above, a session
may ask the kernel to start a brand-new session (a template plus
initial task, never a copy of an existing one) and automatically
receive a link to it. The creator then watches it through the normal
tap: progress events, approvals needing attention, and completion —
with the same sequence resume as any other stream. Provenance records
`started-by` on the new session, so "who launched this and why" is
answerable from the ledger. Stopping the watcher never stops the
started session unless the start request declared tied lifecycle.

## Task routing: user to main, user to any session

Tasks are addressable envelopes, not ambient broadcasts:

`{ target session or "main", task, input refs, budget, priority,
return-to }`

- **User → main** is the default path: the main session receives,
  plans, and may delegate onward.
- **User → any session**: the user (through any attached client) may
  address a task directly to a named linked session. The main session
  acts as router only for metadata — target validation, capability
  check, delivery receipt — it does not silently rewrite or approve
  the task's content.
- **Session → session** uses the same envelope between peers.
- Results return to the `return-to` originator as events and artifact
  references, ledgered at both ends with provenance saying who tasked
  whom. A routed task is still data until the target's policy gate
  accepts it: trust labels apply exactly as for borrowed spans.

Watching is scoped per task: the originator follows that task's
progress via its link role, without automatically gaining a tap on the
target's unrelated streams.

## Link vs subagent (the distinction that matters)

- A **session link** is peer data access: tap a stream, borrow
  artifacts, start-and-watch a session, route tasks. Information flows
  as events and references; there is no result contract owed to a
  parent, because there is no parent — both sides are peers.
- A **subagent** (Part 1, thin-subagents file) is a new session started
  _under_ a parent session, customized by that parent, and it reports
  its result directly back to the parent as a completion contract.

If you need the data, link. If you need the work done and reported,
spawn a subagent.

## Link roles (least privilege first)

- `observer` — tap only; cannot steer or delegate.
- `contributor` — may delegate work packets and steer its own packets.
- `operator` — full participation; granted explicitly, never default.

Roles are per-link, scoped, and expiring. The effective permission is
the intersection of role, the granting session's own grants, and
ontology constraints — a link can never widen what either side could
do alone.

## Protocol sketch (target shape)

- `session.link.request` {target session, role, scope, expiry}
- `session.link.accept` / `session.link.revoke` (either side may revoke)
- `session.tap.subscribe` {link id, since sequence, filter}
- `work.delegate` {packet: goal, acceptance, inputs, budget, scope}
- `work.result` {packet id, outcome, artifact refs, verification}

Link lifecycle: requested → active → suspended (disconnect) → active,
ending at revoked, expired, or drained (delegated work finished and
its final events delivered).

## Safety rules

- Cycles are denied: the link graph is checked at accept time, with
  maximum depth and fan-out, so delegation cannot loop forever.
- Stale borrows fail loudly: artifact refs carry content hashes; a
  changed file invalidates the borrow instead of silently importing
  different bytes.
- Secrets do not cross links by default. A secret reference crosses
  only under an explicit capability on the link, and the canary gate
  (Part 4) watches the borrowing session's context.
- Write conflicts resolve through entity locks and checkpoints, never
  last-writer-wins.
- Parent death does not kill delegated work unless the packet declares
  tied lifecycle; stopping the parent detaches by default.

## Slice order

1. Link types, lifecycle, and role checks in the protocol.
2. Read-only tap with sequence resume over the local socket.
3. Artifact borrowing by reference with hash validation.
4. Work delegation packets and result ledgering.
5. Shared-workspace presence and entity-lock surfacing.
6. Revocation/expiry/cycle tests under fault injection.

## Proof obligations

Tap replay has no gaps or duplicates; revocation stops stream and
writes immediately; borrowed data stays labelled data; a delegated
packet's result is verifiable in both ledgers; cyclic links are
refused at handshake.
