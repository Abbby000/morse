# Client budgets

Owns: the ceilings that keep a thin client thin — idle memory, peak
memory, and render rate — measured from the benchmark baseline rather
than invented targets.

## Numbers and their source

The benchmark harness (Part 4) recorded a self-check baseline first;
budgets derive from it: idle at most 70 MB, peak at most 110 MB, render
rate about 30 per second, kernel growth checked over 200 turns. A
budget is never tightened after the fact to make a check pass; if the
client exceeds it, the client changes.

## Measurement honesty

Memory is process RSS: `/proc` parsing on Linux, process-RSS fallback
on Windows (the equivalence is recorded where the harness lives). The
budget checker runs as a named gate over the three metrics so a
regression fails loudly in review instead of being discovered by a
user with a hot laptop.

## Slice work here

Enforce budgets in the perf checker; bound the client's transcript and
event buffers structurally (ring/cap, not hope); track kernel-side
growth over long sessions so the client is not blamed for server leaks.

## Proof

`scripts/check-perf-budgets.ts` over client idle/peak/render metrics
exits clean on the baseline build, and the long-session test holds
budgets across 200 turns.
