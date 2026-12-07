# World model

Owns: the structured picture of the workspace the agent reasons over —
entities (files, commands, checkpoints), relations between them,
provenance for every fact, and read receipts that go stale honestly.

## Projection discipline

The model enters the prompt through a projection under a caller-set
budget: only facts relevant to the current work, only as many as fit.
Entity ids come from the id helpers, never hand-built strings, so a
file renamed mid-session keeps one identity through its path and
content-hash links rather than becoming two entities.

## Receipts

With a world model present, edits require a fresh read receipt: the
gate sits in tool dispatch (timing), while this folder owns the data
and its staleness rules. A receipt records what was read and when;
fresh-versus-stale is decided by comparing against mutation
records, not by trusting the model's memory of reading.

## Slice work here

World-model foundation (landed): entity/relation storage, trust labels,
provenance, path resolution, receipt staleness. Next: the text-span
ingestion the injection suite found missing — raw tool output cannot
become labelled data without it — and a sanitizer for rendered fields,
which today interpolate verbatim.

## Proof

Model tests cover staleness transitions and projection budgets;
injection cases assert canary text in rendered fields stays in the
data section, never instructions.
