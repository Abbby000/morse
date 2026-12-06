# Thin subagents, customizable by the main agent

Status: proposed design, not implemented. One mechanism (linked
sessions, Part 2) plus a spawn spec the main agent composes at runtime.

## Core idea

A subagent is nothing more than a new session started _under_ the main
session — a child session, created by the main agent from a
declarative spec, reporting its result directly back to that parent.
Not a separate framework, codebase, or special runtime: the same
session lifecycle, the same protocol, the same kernel. The main agent
customizes every meaningful knob within a host-set ceiling — "use this
model, this effort, these tools, this sandbox, this budget" — and the
subagent can never widen its own ceiling.

## Why this stays extremely thin

One spawn path, reused machinery, zero new runtime:

- **Creation** is ordinary session start, with the parent recorded as
  the session's root and the spawn spec as its creation parameters.
- **Watching and reporting** ride the session-link tap (Part 2): the
  parent follows the child's stream and receives its completion
  report over the same channel used for peer sessions.
- **Execution** is the async tool-call handle (sibling file in this
  folder): spawn returns immediately, progress streams, cancel and
  steer apply at safe points.
- **Safety** is the existing policy gate and grant intersection — no
  subagent-specific enforcement code anywhere.
- **Accounting** is the parent's ledger view: child usage rolls up,
  child claims stay unverified until the parent checks them.

If a proposed feature needs a second scheduler, a second protocol, or
a second notions of session, it does not belong in this framework.

## Subagent vs session link

- **Subagent**: child session under a parent. The parent picks the
  model and config, hands over a task, and the child _reports back_
  with a completion contract (outcome, artifacts, evidence refs,
  usage, blockers). The parent owns the child's lifecycle limits.
- **Session link**: peer-to-peer data access between existing
  sessions — tap streams, borrow artifacts, route tasks, start-and-
  watch new sessions. No parent, no report obligation; information
  flows as events and references.

Need work done and reported? Spawn a subagent. Need another session's
stream or data? Link to it.

## The effective-grant rule

Effective capability = host ceiling ∩ parent grant ∩ requested spec ∩
ontology constraints. Intersection is computed at spawn and rechecked
at every dispatch through the same policy gate as built-in tools
(Part 1). A subagent asking for a tool its parent lacks simply does
not get it; the denial is ledgered with the constraint that caused it.

## Subagent types as presets

Types are named spec presets the main agent picks or composes:

- `scout` — read-only exploration: search, read, summarize, cite.
- `builder` — implements within a disjoint write scope.
- `reviewer` — read + test execution; produces evidence, edits nothing.
- `researcher` — external sources, everything trust-labelled.
- `runner` — bounded shell work: tests, builds, benchmarks.
- `specialist` — any of the above plus a domain ontology pack.

A custom type is a preset composed from spec fields and saved by name;
creating one is data entry for the main agent, not a code change.

## Spec fields (all main-agent customizable)

Purpose and done-contract (acceptance criteria); model and effort;
instruction text and skills; tool grants requested; sandbox policy;
workspace mode (read-only, same-workspace with entity locks, or
snapshot-isolated); ontology packs; budgets (turns, tokens, cost,
wall-clock); concurrency class (Part 1 async file); output contract
(result schema plus artifact references); approval mode (ask parent,
ask user via parent, deny-by-default); maximum depth for
sub-subagents (default zero) and fan-out cap; time-to-live.

The spec is immutable after spawn except steering and budget
amendments that stay within the ceiling; amendments are ledgered.

## Execution semantics

Spawning is an async tool call (see the async/steer file in this
folder): the parent gets a handle immediately and progress events
while the subagent runs. The parent can cancel or steer the subagent
at safe points on the child. Parallel fan-out is bounded by the
parent's own budget envelope — children share one accounting ledger
view so a fan-out cannot multiply spend invisibly.

Subagent output arrives as `tool-data` trust with full provenance:
claims need the parent's verification (run tests, read files) before
they count as evidence in the parent's ledger. Results are artifact
references plus a structured summary, never raw transcripts by default.

## Relationship to session links

A subagent can be run as a linked session (Part 2, session-links file):
the parent taps its stream, borrows its artifacts, delegates the work
packet, and revokes at the end. One mechanism serves both human
multi-session work and machine-spawned help — that reuse is the point
of "thin".

## Slice order

1. Spawn-spec types and ceiling intersection validation.
2. Preset library (the six types above) as data.
3. Spawn as an async tool over linked sessions, with handles.
4. Result aggregation under parent verification and ledgering.
5. Steer/cancel propagation and budget envelope sharing.
6. Depth/fan-out caps and rogue-subagent fault injection.

## Proof obligations

A subagent cannot exceed its parent's grants; budgets trip in parent
accounting; child claims verify or stay unverified in the parent
ledger; depth/fan-out caps refuse excess spawns; cancelling a child
kills its tool tree and leaves no orphan writes.
