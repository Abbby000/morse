# Ontology packs

Owns: domain vocabularies as data — the core pack every run carries and
the code-workspace pack for software work — plus the rule that a pack
without tests and evals does not ship.

## Thin by design

A pack declares entity types, relation kinds, and constraints; it
carries no behaviour. The core pack holds the invariants Part 1 already
enforces in code (workspace containment, receipt freshness, checkpoint
presence). The code-workspace pack adds File, ReadReceipt, Checkpoint,
and CommandRun. If a constraint cannot be stated in a pack, that is a
signal the pack vocabulary is wrong — not a license to hard-code the
rule beside the gate.

## Quality gate

A pack ships with unit tests for its declarations and evals showing the
agent behaving under it. The gate rejects test-less packs mechanically,
the same way the repo's test-integrity check rejects quietly deleted
tests. Pruning is part of the discipline: unused declarations get
removed, keeping the pack thin enough to audit in one sitting.

## Slice work here

Core pack with prune check; code-workspace pack; pack quality gate.
(The other agent has the first pack files in their tree now.)

## Proof

Pack tests assert declared types/constraints load and validate;
gate tests feed a test-less pack and assert rejection.
