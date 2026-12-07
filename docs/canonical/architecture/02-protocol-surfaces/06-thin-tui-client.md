# Thin TUI client

Owns: turning the terminal UI into a pure surface — it renders kernel
events and sends commands, and holds no agent logic of its own.

## What "thin" forbids

No tool dispatch, no policy checks, no history ownership, no compaction
decisions in the client. The reducer folds events into view state and
nothing else. Type-ahead queueing and approval presentation stay
client-side because they are interaction concerns; everything that
changes the world goes through the protocol to the kernel.

## First-frame rule

The client paints a first frame before the connection completes, so a
slow kernel start never shows a blank terminal. The transcript is
bounded in memory regardless of session length (budgets live in the
next file), and reconnect replays through the socket's sequence resume
rather than dumping whole history.

## Slice work here

Make the TUI a thin client over the local socket backend; keep a
bounded transcript; paint first, connect second; prove no behaviour
change against the pre-port TUI with the existing driven-frame checks.

## Proof

Client tests render from protocol events alone (fake surface), assert
no agent imports in the client path, and check the first frame appears
before connect completes.
