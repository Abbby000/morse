# Fault injection and the invariant suite

Owns: proof that Part 1's rules hold when things go wrong on purpose —
malformed calls, dropped streams, killed writes, rogue adapters,
stale receipts — instead of only when everything behaves.

## Thirteen invariants under test

No write outside the workspace after symlink resolution; no edit on a
stale or missing read receipt; zero/many anchored-edit matches error;
checkpoint before mutation with rollback; atomic writes keeping mode
and endings; bounded turns/tokens/cost/failures; shell timeouts, caps,
and approval for destructive patterns; secrets kept out of model
context and logs; cancellation stops in-flight work; terminal restored
on every exit; completion claims require evidence; a deleted or
weakened test fails the gate; adapters pass the same policy gate as
built-ins.

## How it is built

A fault-injection harness in evals drives malformed and hostile inputs
through the scripted provider and real tool paths. The invariant suite
then attempts one violation per rule and asserts the system fails
closed. Test-integrity protection (a baseline manifest of test files
and counts) makes quiet deletion of these tests itself a gate failure.

## Exit role

This folder's file set is Part 1's finish line: suite green, injection
green, rollback green, and five-run eval smoke stable. Skipping a red
case here to move faster elsewhere just moves the failure into Part 2
clients and Part 3 constraints.
