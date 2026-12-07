# Local socket backend

Owns: the transport between launcher, kernel, and clients on one
machine — newline-delimited JSON framing with attach/detach and
resume-from-sequence semantics.

## Resume semantics

Every event carries a sequence number. A reattaching client states the
last sequence it saw; the backend replays what it missed and continues
live. That one mechanism covers terminal resize storms, client restarts,
and brief disconnects without a separate sync protocol.

## Discipline

The backend frames and routes; it interprets nothing. Payloads were
already validated at the protocol boundary (Part 2, schema file), and
policy decisions happen in the kernel (Part 1), so the socket layer
stays deliberately dumb — dumb layers are the ones that stay correct
when protocols evolve.

## Slice work here

Socket backend with attach/detach; last-sequence resume; ordering
guarantees under rapid attach/detach churn; clean shutdown when the
kernel exits so no client hangs on a dead socket.

## Proof

Backend tests attach two clients, drop one mid-stream, reattach with a
sequence, and assert exactly the missed events replay — no gaps, no
duplicates.
