# Execution protocol

Owns: how an action becomes a framed request — the ten ordered steps
from identification through verification, and the types that carry a
decision, a checkpoint reference, observations, and an outcome.

## The refusal at the centre

An execution request cannot be constructed without an allowing policy
decision. That single refusal is the protocol-level twin of Part 1's
policy gate: even a buggy or hostile client cannot frame work the
kernel never approved. Decisions, receipts, grants, and sandbox
verdicts are inputs to the decision, not parallel gates.

## Vocabulary

Actions name what would change; decisions say allow or deny with
reasons; checkpoint references tie a mutation to its rollback point;
observations report what actually happened; verification outcomes close
the loop against claims (Part 3's ledger consumes these).

## Slice work here

Execution interface with the ten steps; request construction that
refuses decisionless work; wiring so adapters register at the same
enforcement point as built-ins rather than beside it.

## Proof

Construction tests assert refusal without a decision and success with
an allowing one; conformance tests drive the fake surface through
full request/observation rounds.
