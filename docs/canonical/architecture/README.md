# Architecture breakdown

This folder splits the whole agent framework into four parts that can be
built one slice at a time. Each part folder holds short files, one idea
per file: what it owns, which slices belong to it, how to work its slices
in order, and the gate that proves the part is finished.

## The four parts

- `01-execution-core/` — doing things safely. The agent loop, runtime
  confinement, tool dispatch, the single policy gate, checkpoints, limits.
  This part finishes first because everything else stands on it.
- `02-protocol-surfaces/` — talking to clients. The session and execution
  protocols, the long-lived kernel process, the local socket, the thin
  TUI client, and terminal discipline.
- `03-memory-ontology/` — remembering and judging. The world model,
  ontology packs, constraints feeding the policy gate, trust labels,
  the claim-evidence ledger, compaction, and cost attribution.
- `04-adapters-assurance/` — connecting and proving. Provider and local
  adapters, capability/output controls, routing, evals and benchmarks,
  and the hygiene gates that keep the repo honest.

## Extension designs

- `01-execution-core/08-async-steer-tool-calling.md` — async tool calls
  with handles, concurrency classes, and mid-run steering semantics.
- `01-execution-core/09-thin-subagents.md` — thin subagents the main
  agent composes and customizes within a host-set ceiling.
- `02-protocol-surfaces/09-session-links-not-forks.md` — borrowing
  another session's stream, data, and work by reference, without
  copying (forking) the session.
- `03-memory-ontology/09-ontology-harness-advantage.md` — what the
  ontology harness buys over traditional coding frameworks, honestly
  priced, with the experiment that decides it.
- `05-clients/` — the client framework kept separate: shared contract,
  then CLI, web, and desktop kinds, transport/security, rendering
  state, and conformance testing.

## Dependency order

Part 1 (execution core) gates Part 2's thin client and Part 3's
constraint engine. Part 3 feeds constraints back into Part 1's policy
gate — there is only ever one gate. Part 4 runs beside the other three
as measurement and plumbing, and its exit gates are the dogfooding
criteria for the whole framework.

## Working any slice

1. Read the part README, then the slice file for your topic.
2. Write the failing test named in that file first.
3. Make the smallest change that turns it green.
4. Run the focused test, then the repo checks.
5. Commit only your files, in plain English, then push.

## Status snapshot (2026-12-06)

Part 1 is mid-flight (typed errors landed; plan validation and the
rogue-adapter gate are the other agent's current work). Part 2 has the
protocol types, launcher, kernel process, and socket modules written;
the terminal host wires the handler, kernel process, and client over
an in-memory transport. Budget enforcement still needs landing, as
does the launcher process split over a local socket. Part 3 has the world model
and the start of the ontology packs. Part 4 has the stack, test-integrity,
decision-pointer, manifest-sync, canary, license, and injection checks
written and passing locally.
