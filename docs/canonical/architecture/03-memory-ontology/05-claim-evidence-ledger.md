# Claim-evidence ledger

Owns: the append-only record that decides whether "done" is a fact or
a hope. Model text proposes; tool evidence disposes.

## Records

Claims (acceptance criteria and assertions), evidence (tool
observations tied to claims), and mutations (what changed, under which
checkpoint) append as facts. Resolution is mechanical: no evidence
means unverified, failed evidence means refuted, passing fresh
evidence means verified. Missing evidence never resolves to verified,
whatever the model's confidence sounds like.

## Reporting

A ledger-derived report lists verified work and keeps an explicit
unverified section, so gaps stay visible instead of being averaged
away. False completions are a detectable report outcome, which is what
lets completion gating in the loop stay honest without trusting prose.

## Slice work here

Ledger core and completion gating (landed and ratified); ledger-derived
report with the unverified section; replay verification is the next
file. Token/latency attribution (its own file) extends these records
rather than inventing a parallel journal.

## Proof

Verify tests cover support, refute, stale, unsupported, and no-claims
paths; loop tests show a run cannot report completion on text alone.
