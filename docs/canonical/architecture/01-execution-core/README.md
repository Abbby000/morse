# Part 1 — Execution core

Question this part answers: can the agent act in the world without
breaking anything, and stop cleanly when told to?

Everything in the framework eventually becomes an action: a model turn, a
tool call, a file write, a shell command. This part owns the machinery
that turns intent into action safely — one loop, one policy gate, one
runtime confinement boundary, checkpoints before every mutation, and
hard limits on turns, tokens, cost, and repeated failure.

## Files in this folder

- `01-agent-loop.md` — turn structure, streaming, stop conditions.
- `02-runtime-confinement.md` — the single OS-access boundary in core.
- `03-policy-enforcement.md` — the one gate every action must pass.
- `04-tools-and-dispatch.md` — tool registry, grants, dispatch order.
- `05-checkpoints-rollback.md` — snapshot before mutation, restore after.
- `06-limits-cancellation-errors.md` — budgets, aborts, typed errors.
- `07-fault-injection-invariants.md` — proving the rules drop nothing.
- `08-async-steer-tool-calling.md` — non-blocking calls and mid-run
  steering (proposed).
- `09-thin-subagents.md` — main-agent-customizable disposable workers
  under a grant ceiling (proposed).

## Slice order inside the part

Confinement and the policy gate come first, then dispatch migration,
then the mutation-safety set (receipts, anchored edits, checkpoints,
atomic writes), then limits and cancellation, then fault injection,
and finally the invariant suite that tries to break every rule at once.

## Exit gate

The invariant suite green, fault injection green, rollback demonstrated
after a deliberately failed write, and the eval smoke set stable across
five consecutive runs. Until then, Parts 2 and 3 do not treat the
execution foundation as stable.
