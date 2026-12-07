# Routing and efficiency experiments

Owns: trying alternatives without betting the run on them — model
routing in shadow mode first, and the ontology on/off comparison last,
each with kill criteria written before the experiment starts.

## Shadow routing

Routing picks a model per turn from catalog data (Part 4, connect
file). Shadow mode makes the pick and logs it, but executes the
incumbent's choice; the diff between shadow picks and real outcomes is
the evidence for promotion. A global off switch sits above the
experiment, because an experiment you cannot switch off quickly is a
liability wearing a lab coat.

## Ontology on/off

The deciding experiment for Part 3: same tasks, same budgets, ontology
constraints on vs off, five runs each, pass/fail and cost recorded
against kill criteria fixed in advance. If the packs do not earn their
context cost, the honest outcome is to thin or remove them — the
experiment exists to make that outcome cheap to choose.

## Efficiency ledger

Token/latency attribution (Part 3) is what makes either experiment
readable; without per-purpose usage and an injectable clock, routing
and ontology comparisons are vibes. Sequence: attribution first,
shadow routing second, A/B last.

## Proof

Shadow-mode tests assert picks are logged and execution unchanged;
the A/B report records runs, spread, and the kill-criteria verdict.
