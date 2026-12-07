# Constraint engine

Owns: turning pack declarations into policy inputs at decision time,
so the same gate that judges built-in tools also judges untrusted
ones — with no second enforcement path to drift.

## Inputs, not a gate

The engine evaluates constraints from loaded packs and hands verdicts
to Part 1's policy point as inputs, alongside capability grants and
sandbox checks. Dispatch is timing; this folder is data. Untrusted
tools, packs, and plugins are denied until annotated, and annotation
itself is recorded provenance the ledger can audit.

## Scoped approvals

Allow-always approvals minted here are scoped (command pattern, path,
duration), expire, and write to the ledger. Permanent ambient trust is
exactly the failure this design removes: an approval nobody can scope
or expire is a standing invitation.

## Slice work here

Constraint engine feeding the policy point; scoped expiring approvals;
reproduce the Part 1 invariant suite with constraints sourced from
packs (the P1 exit) — same tests, new source of rules, unchanged
verdicts.

## Proof

Engine tests show denial for unannotated tools, expiry on schedule,
and the invariant suite green twice: once code-sourced, once
pack-sourced.
