# Tools and dispatch

Owns: the tool set the model can call, how schemas are declared once
and reused for both the model-facing definition and argument
validation, and the order in which a call is checked before it runs.

## Registry discipline

One schema per tool drives everything: the provider sees the same
shape validation enforces. Tools are registered explicitly by the host
through the composition root; core never reaches into adapters.
Capability grants are per-agent values built fresh by the host, never
module state — module state would leak grants between agents sharing a
process.

## Dispatch order

A call is checked against its capability grant first (absent registry
means no gate; present registry without a grant means an unavailable
result, not a throw), then policy (Part 1, policy file), then the
tool itself through the runtime boundary. Mutations additionally need
a checkpoint (see the checkpoints file) and, where the world model is
present, a fresh read receipt for edits.

## Built-in set

Read (numbered, paged, binary-probed), edit (exact or anchored match;
zero or many matches is an error), shell (approval-gated, timeout and
output caps in the runner), list (link-safe, capped), and search follow
the same pattern. Nothing is sandboxed by default in base instructions;
enforcement comes from the adapter a host actually composes.

## Proof

Tool tests cover schema validation, grant denial, containment, edit
anchoring, and approval plumbing; a host without a capability gets a
clean unavailable result instead of an import-time failure.
