# Part 3 — Memory and ontology

Question this part answers: what does the agent know, where did it learn
it, and which of it is allowed to act as an instruction?

The world model holds entities, relations, provenance, and trust labels
as data. Ontology packs declare the entity types and constraints a
domain needs — kept deliberately thin. Constraints feed Part 1's single
policy gate; they never become a second gate beside it. Around the model
sit the claim-evidence ledger (completion requires evidence), replayable
journals, deterministic compaction, and token/latency attribution.

## Files in this folder

- `01-world-model.md` — entities, relations, receipts, projection.
- `02-ontology-packs.md` — core and code-workspace packs, pack gating.
- `03-constraint-engine.md` — constraints as policy-gate inputs.
- `04-trust-labels-provenance.md` — what may act as instruction, and why.
- `05-claim-evidence-ledger.md` — claims, evidence, completion status.
- `06-compaction.md` — shrinking context without losing the goal.
- `07-token-latency-attribution.md` — cost accounting in the journal.
- `08-replay-verification.md` — re-running a session from its ledger.

## Slice order inside the part

Packs first (core, then code-workspace, with a quality gate), then the
constraint engine on the existing gate, then invariant reproduction
from ontology-sourced constraints. Trust labels and provenance grow out
of the injection suite's findings. Compaction determinism and ledger
attribution follow once the journal shape settles.

## Exit gate

Existing invariant tests pass unchanged while their constraints come
from the packs; a full session replays identically from its ledger;
the injection suite's blocked cases find their missing exports here.
