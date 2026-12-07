# Token and latency attribution

Owns: knowing what each turn cost — in tokens and in time — recorded
where the ledger already lives, so budgets in Part 1 have real numbers
to trip on.

## Current state (from the design draft)

Normal turns already emit one usage event per turn into the journal.
Compaction summary usage is folded into totals only and never emitted,
so it is invisible in the ledger today. The CLI counts turns from usage
events, which means naively emitting compaction usage would silently
inflate turn counts; every usage record therefore needs a `purpose`.
For latency there is no clock to inject: the agent calls `Date.now()`
directly in four places and the scripted provider has no clock hook,
so wall-clock assertions would be flaky by design.

## Design

Attribution fields (`purpose`, `turnIndex`, `model`, optional cost)
ride the existing journal usage event — optional in the type so
existing fixtures keep compiling — leaving the verification ledger
untouched. Latency adds per-turn model time and a residual framework
time on run completion, driven by an injected `now()` on the agent
config with a fake-clock test wrapper.

## Slice work here

D-01 token attribution first (fields + purpose), then D-02 latency
(clock injection + timing fields). Note the older slice specs point at
a journal path that moved in the restructure (now
`packages/core/src/events/journal.ts`) and under-budget the files
touched; the draft corrects both.

## Proof

Journal tests assert per-purpose totals; fake-clock tests assert
latency splits exactly, with zero wall-clock dependence.
