# Ontology harness vs traditional coding frameworks

Status: design rationale. This file states what harnessing the ontology
buys over a traditional coding-agent framework, what it costs, and how
we will know which side is winning.

## The traditional shape

A traditional coding framework hard-codes its smarts: prompts with
baked-in rules, tool lists assembled in code, regex guards per tool,
config flags for behaviour, and framework-specific glue for every new
domain. Rules live beside their enforcement, so the same rule gets
written three ways (prompt, validator, UI hint) and drifts in three
directions. Adding a domain means editing the framework. Explaining a
denial means reading code and guessing which of the three copies fired.

## The ontology harness shape

Here the domain is data, loaded through packs (see the packs file in
this folder):

- Entities and relations are declared, not implied by tool code.
- Constraints are policy-gate inputs evaluated at decision time; the
  gate itself never changes when a pack changes.
- Trust and provenance travel with every fact, so "the tool observed
  this" and "the model asserted this" are different, queryable things.
- New domains ship as packs with tests and evals, gated mechanically,
  instead of as framework forks.
- Every decision caused by a constraint cites the constraint id, so a
  denial explains itself from data, not from a code read.

## Concrete advantages

1. One rule, one home. Containment, receipt freshness, checkpoint
   presence, and approval scoping state once in packs and enforce once
   at the gate; prompt text merely references them.
2. Domains compose. Core pack plus code-workspace pack plus a future
   docs pack stack without core edits; conflicts surface as constraint
   collisions in tests, not as mystery behaviour.
3. Auditability. The ledger can answer which pack, which constraint,
   and which provenance produced any given allow/deny — traditional
   stacks reconstruct this from logs and luck.
4. Safer extension. Untrusted packs deny by default until annotated;
   the failure mode for a bad pack is refusal, not silent obedience.
5. Measurable value. Ontology on/off is an experiment with kill
   criteria (Part 4, routing file): if packs do not earn their context
   cost in fewer violations and better completions, the design says
   thin them or remove them.

## Honest costs

Modelling effort up front; a pack that goes stale is worse than no
pack, because it lies with authority; over-constrained packs produce
false denials that train users to bypass; debugging crosses a data/code
boundary until the tooling (constraint explainers) matures. The prune
discipline and the pack quality gate exist precisely to pay these down.

## Slice order

Packs and gate (sibling files here) → constraint engine → invariant
suite reproduced from pack-sourced constraints → trust/provenance
completion (injection suite's blocked exports) → on/off experiment
with recorded verdict.

## Proof obligations

Same invariant verdicts from data as from code; constraint-cited
denials in tests; A/B report with pre-registered kill criteria. If
those cannot be produced, the advantage claim stays a hypothesis.
