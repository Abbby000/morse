# Web client

Status: target design (tranche S3). No web surface exists yet; this
file fixes its technical shape before code, behind the wave gates in
the transport/security file.

## Role

A browser client for the same kernel: controller role can prompt,
approve, and steer; observer role is read-only by protocol, not by
hiding buttons. Observer enforcement is server-side — the kernel
refuses command classes the attached role may not send.

## Technical shape

- Served by the existing headless server's static surface once S3
  opens; API and SSE event stream reuse server routes (health, models,
  sessions, runs, events, checkpoints) rather than a bespoke socket.
- Session restore on load from server-persisted metadata + history;
  live updates over SSE with sequence numbers, reconnect = replay from
  last sequence (same rule as the local socket).
- Rendering: shared view-state rules from the rendering-state file in
  this folder; theming from the same token source as the TUI so light/
  dark behaviour matches across kinds.
- Approvals: pending-request cards keyed by id; allow-always still
  mints scoped, expiring grants server-side (Part 3), never in-page.
- Steer controls per Part 1's async/steer design: cancel running call,
  reprioritize queue, redirect next turn — at safe points only.

## Lifecycle

Tab close ≠ session death: the kernel keeps the session; reopening
reattaches by sequence. Multiple observers can watch one session;
exactly one controller holds steer/approve rights at a time, transfer
is an explicit protocol action.

## Proof obligations

Conformance suite as `web` plus observer-cannot-approve cases,
reconnect-replay cases, and a no-agent-logic audit of the bundle
(no dispatch/policy code ships to the browser).
