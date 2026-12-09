# 08 - Waves, dependencies, and definition of done

## Dependency DAG

```
P0 protocol split
 ├── P1 event stream
 │    ├── P2 session handler
 │    │    ├── P4 kernel process/host  ──► C1 TUI thin client ──► C3 conformance ──► C4 web ──► C5 desktop
 │    │    └── P3 session links ──► A6 subagents
 │    └── A11 replay
 ├── C0 client contract ──► C1, C8, C11
 └── A2 policy gate
      ├── A1 kernel host interface
      ├── A4 tools caps/checkpoints
      ├── A7 memory/ontology ──► A9 routing
      └── A3 acceptance/ledger ──► A8 approvals, E4 ontology A/B

A5 async tools ──► A6 subagents
P4 ──► A5
P4 ──► C2 classic hardening
P4 ──► P5 server transport ──► P6 auth ──► C10 client security
C0 ──► C7 embed SDK
E0 gates ──► everything (wiring, not blocking)
E3 eval matrix ──► E2 perf ──► C9 client budgets
```

## Wave plan

Each wave ends in a green focused gate and a handoff note. No wave starts a workstream
whose dependency is not merged.

### Wave 0 - Seams (serial-ish)

| Slot | Workstream | Deliverable                                                   |
| ---- | ---------- | ------------------------------------------------------------- |
| 1    | P0         | `@morse/protocol` exists, core imports migrated, shim deleted |
| 2    | A2         | policy gate mandatory in every host                           |
| 3    | E0         | every existing checker wired or explicitly parked             |
| 4    | D0         | ADR-0002 protocol package accepted                            |

Exit: typecheck across packages, focused protocol and policy tests green.

### Wave 1 - Kernel spine

| Slot | Workstream | Deliverable                                                     |
| ---- | ---------- | --------------------------------------------------------------- |
| 1    | P1         | event stream reader/writer, seq assignment, replay              |
| 2    | P2         | all 12 session methods dispatched against a kernel              |
| 3    | C0         | `@morse/client` contract + memory transport                     |
| 4    | A4         | output cap at dispatch, expand tool, checkpointed adapter tools |
| 5    | E3         | eval runner repeats and reports variance                        |

Exit: a fake client drives a real kernel through the protocol in tests.

### Wave 2 - First real client and host

| Slot | Workstream | Deliverable                                             |
| ---- | ---------- | ------------------------------------------------------- |
| 1    | P4         | kernel daemon over socket; reattach and recovery        |
| 2    | C1         | TUI is a thin client; first frame; resume               |
| 3    | C2         | classic cleanup registry; headless/doctor over endpoint |
| 4    | A3         | acceptance criteria and persisted ledger                |
| 5    | A7         | pack loader, structural prompt, span ingestion          |

Exit: `morse` starts a kernel, the TUI attaches over a socket, a second client
reattaches by seq, and the CLI has no agent imports. This is the "CLI TUI first"
milestone.

### Wave 3 - Composition

| Slot | Workstream | Deliverable                                     |
| ---- | ---------- | ----------------------------------------------- |
| 1    | P3         | links: tap, borrow, delegate, revoke            |
| 2    | A5         | async scheduler, handles, idempotency, steering |
| 3    | A8         | scoped approvals in CLI and TUI, ledgered       |
| 4    | C3         | conformance suite runs the real TUI and CLI     |
| 5    | E2         | perf harness and committed baselines            |

Exit: conformance green for `cli` and `tui`; budgets fail on a deliberate regression.

### Wave 4 - Reach and delegation

| Slot | Workstream | Deliverable                           |
| ---- | ---------- | ------------------------------------- |
| 1    | P5         | server SSE replay, WS, session routes |
| 2    | P6         | scoped auth and tenancy               |
| 3    | C4         | web client passes conformance         |
| 4    | A6         | subagents as linked sessions          |
| 5    | A9         | routing policy + shadow comparison    |
| 6    | E4         | ontology A/B report with verdict      |

Exit: a browser and a terminal attach to the same server session; a parent spawns
children with narrowed grants.

### Wave 5 - Everywhere

| Slot | Workstream | Deliverable                                     |
| ---- | ---------- | ----------------------------------------------- |
| 1    | C5         | desktop shell + sidecar                         |
| 2    | C7         | embed SDK + example bot                         |
| 3    | A12        | second/third provider adapters pass conformance |
| 4    | C6         | mobile/IDE surfaces (subset)                    |
| 5    | P3+        | mesh delegation across hosts                    |

Exit: the same conformance suite runs on five surfaces; one session spans two hosts.

## Parallel schedule (six implementation slots max)

```
Wave 0:  [P0] [A2] [E0] [D0]
Wave 1:  [P1] [P2] [C0] [A4] [E3]
Wave 2:  [P4] [C1] [C2] [A3] [A7]
Wave 3:  [P3] [A5] [A8] [C3] [E2]
Wave 4:  [P5] [P6] [C4] [A6] [A9] [E4]
Wave 5:  [C5] [C7] [A12] [C6] [mesh]
```

The serial spine (`P0 -> P1 -> P2 -> P4 -> C1 -> C3 -> C4`) always has exactly one owner.
Everything else fans out.

## Definition of done (per workstream)

1. Code compiles and focused tests pass.
2. `bun run static` passes for the files owned (or the subset the repo supports locally).
3. New behavior has a test that failed before and passes after.
4. Docs touched by the workstream are updated, including the nearest README.
5. Shared-manifest changes are either owned or returned as a patch request.
6. Handoff note names the interface and files for the next workstream.
7. No file outside the owned paths is modified.
8. If a doc claim was wrong, the correction is included.

## Definition of done (per wave)

- All wave workstreams report done or blocked with a reason.
- The wave's exit command passes.
- The gap report's affected rows are updated.
- One reviewer pass per workstream (standards + adversarial).
- `D0` records any decision that changed the plan.

## Stop-the-line rules

- If P0 changes a protocol shape, downstream workstreams pause until the shim is updated.
- If A2 makes `pep` required, every host workstream must compile before anything else merges.
- If a gate fails, fix the code or shrink a baseline after fixing. Never raise a baseline.
- If two workstreams collide on a file, the one that does not own it stops and reports.
- If a test is flaky, quarantine it with an issue; do not delete or weaken it.

## Status 2026-12-09 (measured in the shared checkout)

Rows carry only what was checked this session. "Partial" means the seam exists
but the deliverable's exit is not met. Sources: `.agents/work/audits/*`.

| Wave | Slot | Status | Evidence |
| ---- | ---- | ------ | -------- |
| 0 | P0 `@morse/protocol` package | **partial** | ADR-0002 accepted, but `packages/protocol` does not exist; protocol code lives in `packages/core/src/protocols/` |
| 0 | A2 policy gate mandatory in every host | **partial** | PEP module and constraint engine exist (`packages/core/src/policy`, `ontology/constraints.ts`); no host composes `constraintPep` (WS-C audit) |
| 0 | E0 every checker wired | **done** | `scripts/check-static.ts` orchestrates 24 gates; the pack-evals gate was the last unwired checker and is now wired |
| 0 | D0 ADR-0002 | **done** | `docs/canonical/adr/0002-protocol-package.md` |
| 1 | P1 event stream + replay | **partial** | domain event journal, JSONL session and SSE exist; `scripts/replay.ts` verifies the 4-event fixture; combined journal+ledger replay is open (C-07) |
| 1 | P2 all 12 session methods | **partial** | `SESSION_METHODS` declares all 12; `ledger.get` has no implementation (C audit) |
| 1 | C0 `@morse/client` + memory transport | **open** | `packages/client` does not exist; the TUI client is a 14-line stub (B-12 audit) |
| 1 | A4 output cap, expand tool, checkpoints | **partial** | expand tool tested; checkpoint rollback done (A-07); the cap is wired opt-in but no host sets it (D-03) |
| 1 | E3 eval runner repeats + variance | **done** | `evals/runner.ts` supports `--repeat N` and reports pass counts, mean and duration stddev |
| 2 | P4 kernel daemon over socket | **partial** | kernel process and local socket backend exist; reattach is tested at unit level |
| 2 | C1 TUI thin client | **partial** | the TUI still calls the in-process agent (B-12); this is the critical-path bottleneck |
| 2 | A3 acceptance + persisted ledger | **partial** | acceptance and the in-memory verification ledger exist; `ledger.get` persistence is missing (C-06/C-07) |
| 2 | A7 pack loader + span ingestion | **partial** | packs, constraint engine and projection exist; no pack loads at runtime and projection is not wired into the prompt (C-03/E-03) |

Focus next on the serial spine `P0 -> P1 -> P2 -> P4 -> C1 -> C3`. The
highest-leverage row is C1, because the TUI still holds agent logic. P0's
package split and `ledger.get` are the two structural blockers behind it.
