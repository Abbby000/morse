# Replay verification

Owns: proving a recorded session happened as recorded — replay the
ledger and journal, and check the same claims resolve the same way.

## Inputs

Hosts already record sessions as JSONL event streams, and checkpoints
carry history between agent instances. Replay treats those artifacts
as evidence: same inputs, same scripted provider turns, same ledger
appendices. Divergence anywhere — a missing event, a mutated record, a
claim resolving differently — is a finding, not a shrug.

## Why it closes the loop

Completion gating (ledger file) decides during the run; replay verifies
after the fact, including runs produced by other surfaces (Part 2) or
future adapters (Part 4). Long-session correctness (compaction file)
only means something if the compacted history still replays to the
same verdicts.

## Slice work here

Ledger-derived replay: load a session, re-derive claim resolutions,
diff against the recorded ones, and report the unverified remainder
honestly. Depends on the ledger report slice; the golden session
fixture (Part 2) is the first replay target.

## Proof

Replay tests seed a known session, replay it, and assert identical
resolutions; tamper one record and assert the diff catches it.
