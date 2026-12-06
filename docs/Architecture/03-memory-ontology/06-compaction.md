# Compaction

Owns: shrinking long histories without losing the thread — goal,
acceptance criteria, plan, entities, and open claims survive every
compaction, by construction rather than by summarizer luck.

## Rules

The newest group is always kept whole; a tool round is never split.
Summarising compaction makes one low-effort, tool-free model call with
a truncation fallback, so compaction itself can never mutate the
workspace. Determinism is the slice goal: same history in, same
retained set out, with retention checks asserting the protected items
are still present after every pass.

## Why determinism matters

A nondeterministic compaction makes replay (next file) unverifiable
and cost attribution (next-but-one) unreproducible. The retention
contract is also what lets 200-turn sessions stay inside Part 2's
client budgets: the kernel keeps summaries, the client keeps a bounded
transcript, and neither silently drops the goal.

## Slice work here

Existing tracker/summarizer (landed) → deterministic retention-checked
compaction. The ledger design draft adds one requirement found there:
compaction usage must be emitted with a purpose marker, since the CLI
counts turns from usage events today.

## Proof

Context tests assert protected items survive, newest group intact,
tool rounds unsplit; long-session runs hold token budgets with equal
outcomes run to run.
