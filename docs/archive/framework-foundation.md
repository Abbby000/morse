# Framework foundation

Date 2026-12-05. This is the path that makes the framework a stable foundation before the agent is built on it. It adds no requirements. Slice specs under `.agents/work/slices/` stay the contract for each commit.

When the backlog status column and `.agents/work/state.md` disagree, `state.md` wins. When the design documents disagree, use the conservative reading already recorded in `.agents/work/doc-issues.md`.

Sources, in the order they constrain this path:

- `.agents/documentation/ARCHITECTURE.md` section 12 (thirteen invariants) and section 19 (P0 through P9). The roadmap is subordinate to the reliability plan. A phase starts when the previous phase's exit criteria are met. Eval and observability may run beside that work.
- `.agents/documentation/agent-hardening-plan.md` Stages 0 through 10 and the dogfooding gates.
- `.agents/documentation/Interaction Surfaces One Foundation, Many Tranches.md` tranches S0 through S8.
- `.agents/work/requirements.md` REQ-001 through REQ-106.
- `.agents/work/backlog.md` for slice dependencies. Its status column is stale for H-05 through H-14 and B-01 through B-06.
- `.agents/work/state.md` and `docs/framework-progress.md` for what is already on `main`.

## What "stable" means

The foundation is the execution layer and the session contract every surface speaks. The agent is the behavior built on that contract: model turns, tools, and later domain packs. Those wait until the gates below are green.

P0, from `ARCHITECTURE.md` and the hardening plan, with the D-11 reading: invariants enforced in code, the fault-injection suite green, rollback working, and the eval smoke set stable across at least five runs (D-14). Interface findings stay with P5 and Stage 9.

The process shape, from the surfaces document and strength bar S8: a CLI launcher, a long-lived kernel, and a thin client over a local socket. Closing the TUI leaves the session alive. The client holds no agent logic.

The ontology stays thin and feeds the same policy gate. Existing invariant tests still pass when their constraints come from the ontology. That is P1, and it follows P0.

Remote surfaces (S3 onward), MCP, extra packs, and the ontology on/off comparison stay off this path. D-12: no remote surface until Wave 1 injection work and Wave 2 authentication and isolation have both passed. F-01 writes the S3 through S8 plan and ships no code.

## Already on main

Do not redo these. Hashes are from `.agents/work/state.md` and `.agents/work/backlog.md`.

| Slices     | What landed                      | Commit               |
| ---------- | -------------------------------- | -------------------- |
| H-05       | Scripted provider                | `4e3782f`            |
| H-06       | Claim and evidence ledger        | `9c6f62f`            |
| H-07       | Completion gating in the loop    | `0b938d7`            |
| H-08       | Eval harness                     | `2d053a5`            |
| H-09       | World-model foundation           | `3902258`            |
| H-10, H-12 | TUI signals and type-ahead       | `2af00af`, `4ba2d5d` |
| H-11, H-13 | TUI layout and code highlighting | `df75f7a`, `80edf3f` |
| H-14       | Hooks and CI stack verifier      | `e49ab37`            |
| B-01       | Session Protocol interface       | `56471f6`            |
| B-02       | Execution Protocol interface     | `1dcbf2a`            |
| B-03       | Boundary schema validation       | `d686db5`            |
| B-04       | Version handshake                | `ed2842d`            |
| B-05       | Protocol ADR                     | `dc53893`            |
| B-06       | Golden transcripts               | `c8d34b8`            |

Two files exist and do not close their slices.

`evals/surface-harness.ts` speaks the public protocol and holds no kernel. B-07 is closed when `bun test evals/surface-conformance.test.ts` is recorded against the slice spec. The surfaces document's S0 exit is stronger: the existing TUI runs through the protocol with no behavior change. That exit is B-12. D-13 keeps those two exits separate. Slice B-07 itself migrates no real surface.

`scripts/bench-harness.ts` reads `/proc/<pid>/status` on Linux and the current process RSS on Windows. B-08 is closed when `bun scripts/bench-harness.ts --self-check` passes and `.agents/work/benchmark-baseline.md` exists. That baseline file is absent. Record the baseline before any optimization.

Sequencing debt: the backlog says B-01 depends on A-01. A-01 is still pending. The protocol types landed first. `createExecutionRequest` already refuses a request that lacks an allowing decision. A-01 is the single implementation of that decision. Do not add a second gate.

## Decisions to record before the slice they block

| Decision       | Conservative reading already written                                                                     | Blocks                                                                            |
| -------------- | -------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| H-01 / REQ-100 | A dependency install, upgrade, or removal needs a row in `decisions.tsv`                                 | H-02, H-03, H-04, and anything that still fails `bun run scripts/verify-stack.ts` |
| D-11           | P0 uses the dogfooding gates except the Stage 9 interface findings                                       | Claiming P0 done                                                                  |
| D-12           | No remote surface until Wave 1 injection work and Wave 2 auth and isolation pass                         | S3 through S8, any real remote client                                             |
| D-13           | S0 is interfaces and a fake harness. P5 is a stable protocol v1                                          | Calling B-07 a stable protocol                                                    |
| D-14           | At least five runs per task                                                                              | REQ-095, D-07, any pass-rate claim                                                |
| D-16           | Verification stays on every mutating action. A skip is allowed only for a pure query                     | Any fast path in the kernel                                                       |
| D-19           | Mitigate R6 and R26 in Wave 1: untrusted tools denied until annotated, and allow-always approvals expire | A-16, C-03, C-05, before dogfooding                                               |
| B-05 follow-up | MCP and LSP stay UNVERIFIED until cited for a chosen version or recorded as deliberate non-adoption      | Treating the ADR as finished for tool adapters                                    |
| D-23           | Do not add a `lint` script or a linter dependency without a decision record                              | Any new checker                                                                   |

D-08 through D-10, D-15, D-17, D-18, and D-20 through D-24 have conservative readings in `doc-issues.md`. Apply them when the slice you are in touches that conflict. They do not reorder the path below.

## How each slice is finished

One intent, one commit, reverted by one `git revert`. Write the failing test named in the slice spec first. Run `bun run scripts/verify-stack.ts` at session start and before the commit. Stage only the slice paths. Do not pass `--no-verify`. The slice's acceptance commands are the exit. A file on disk is not an exit.

## Path 1. Keep the tree honest (WS-H)

Run `bun run scripts/verify-stack.ts` first. If it fails, stop and finish H-01 under an owner decision. If it passes, H-01's install blocker is clear and the decision row for REQ-100 is the remaining H-01 work.

| Order    | Slice | Depends on     | Proves                                                                                                   |
| -------- | ----- | -------------- | -------------------------------------------------------------------------------------------------------- |
| 1        | H-01  | owner decision | Install repair is recorded. REQ-100, REQ-103                                                             |
| 2        | H-02  | H-01           | `@morse/ui` imports exist. REQ-101                                                                       |
| 2        | H-03  | H-01           | Generated docs match their generators. REQ-102, REQ-036                                                  |
| 2        | H-04  | H-01           | Stack facts carry dated corrections. REQ-106                                                             |
| 3        | H-15  | H-04           | `decisions.tsv` points at paths that exist. REQ-105                                                      |
| any time | H-16  | H-08, done     | Deleting or weakening a test fails the gate. REQ-012, REQ-037                                            |
| 4        | H-17  | H-03, H-15     | Manifests, modules, and docs stay in sync. REQ-036, REQ-080, REQ-082, REQ-099, REQ-104, REQ-105, REQ-106 |

H-16 is the test-integrity invariant. Start it as soon as the stack gate is green. It does not wait for H-01 once H-08 is on `main`.

## Path 2. Execution foundation (WS-A)

This is P0. Start here. Protocol stability, the thin client, and the ontology wait for it. A-15 and A-16 may proceed as soon as A-01 is green. Everything else follows the dependencies.

The thirteen invariants this path puts in code (`ARCHITECTURE.md` section 12, REQ-001 through REQ-013):

1. No write outside the workspace root after symlink resolution.
2. No edit without a fresh `ReadReceipt`, and a stale receipt is rejected.
3. Zero matches or multiple matches on an anchored edit is an error.
4. Checkpoint before every mutation, with one-command rollback.
5. Atomic writes that preserve permissions, line endings, and encoding.
6. Every turn bounded by turns, tokens, cost, and repeated failures.
7. Shell timeouts, output caps, process-group kill, and approval for destructive patterns.
8. Secrets never reach the model or the logs.
9. Cancellation stops in-flight work.
10. Terminal and child processes are restored on every exit path.
11. Completion claims require evidence. H-07 already wires the ledger. A-13 keeps the test.
12. A deleted or weakened test fails the gate. That is H-16.
13. Adapters and plugins pass the same policy gate as built-ins.

| Order | Slice | Depends on                                     | Proves                                                                                                     | Requirements                                       |
| ----- | ----- | ---------------------------------------------- | ---------------------------------------------------------------------------------------------------------- | -------------------------------------------------- |
| 1     | A-01  | none                                           | One policy enforcement point. An action with no decision cannot be dispatched. Callers stay where they are | REQ-002, REQ-013, REQ-016, REQ-019                 |
| 2     | A-02  | A-01                                           | One runtime module owns filesystem and process access                                                      | REQ-001, REQ-005, REQ-007, REQ-016, REQ-072        |
| 3     | A-03  | A-02                                           | Core tool filesystem callers go through that runtime                                                       | REQ-001, REQ-016                                   |
| 4     | A-04  | A-03                                           | Traversal and symlink tests try to escape and fail                                                         | REQ-001, REQ-021                                   |
| 4     | A-07  | A-03                                           | Checkpoint before mutation, and rollback after a failed write                                              | REQ-004, REQ-094                                   |
| 4     | A-15  | A-01                                           | Typed errors with a model-readable and a user-readable message                                             | REQ-007, REQ-016, REQ-076                          |
| 4     | A-16  | A-01                                           | A rogue adapter is denied                                                                                  | REQ-013, REQ-016, REQ-019, REQ-073                 |
| 5     | A-05  | A-04                                           | Edit requires a fresh `ReadReceipt`                                                                        | REQ-002, REQ-024                                   |
| 5     | A-08  | A-07                                           | Atomic write keeps permissions and CRLF                                                                    | REQ-005                                            |
| 5     | A-09  | A-07                                           | Turn, token, cost, and repeated-failure limits each trip                                                   | REQ-006, REQ-030                                   |
| 5     | A-14  | A-07                                           | Mutations on one entity are serialized                                                                     | REQ-027                                            |
| 6     | A-06  | A-05                                           | Exact or anchored edit. Zero or many matches is an error                                                   | REQ-003                                            |
| 6     | A-10  | A-08                                           | Shell timeout, output cap, process-group kill                                                              | REQ-007, REQ-017, REQ-021                          |
| 6     | A-11  | A-09                                           | Abort during a provider call and during a tool call stops the work                                         | REQ-009                                            |
| 6     | A-12  | A-09                                           | Fault injection: malformed calls, dropped streams, killed writes                                           | REQ-004, REQ-009, REQ-028, REQ-093                 |
| 6     | A-17  | A-09                                           | A structured plan is validated before execution                                                            | REQ-045                                            |
| 7     | A-13  | A-04, A-06, A-07, A-08, A-09, A-10, A-11, A-12 | The invariant suite tries to violate each rule and fails closed                                            | REQ-001 through REQ-013, REQ-041, REQ-075, REQ-092 |

P0 exit is A-13 green, A-12 green, A-07 rollback green, and `bun evals/runner.ts --runs 5 --smoke` stable (REQ-041, REQ-092, REQ-093, REQ-094, REQ-095). REQ-098, the interface findings, waits for Path 3.

D-03, the output cap, depends only on A-10. It may land beside A-11. It is listed again on Path 5 because its requirement lives in WS-D.

## Path 3. Protocol and process model (WS-B remainder)

B-01 through B-06 are done. Finish the harness and the measurement before any launcher. B-07 and B-08 may run beside Path 2: they do not execute actions and they do not move callers. B-09 waits until A-01 is green, so the process that launches already has one policy gate. B-12 waits until A-13 is green, so the client attaches to a kernel that already enforces the invariants.

| Order | Slice | Depends on           | Proves                                                                                                                                                                                                          | Requirements                                                         |
| ----- | ----- | -------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------- |
| 1     | B-07  | B-06, done           | A fake surface sends commands and reads events through the Session Protocol only                                                                                                                                | REQ-034, REQ-051                                                     |
| 2     | B-08  | B-07                 | Benchmark self-check, then a recorded baseline. Windows RSS is the source already coded in `scripts/bench-harness.ts`. The baseline file is the missing exit                                                    | REQ-060, REQ-066, REQ-067, REQ-072                                   |
| 3     | B-09  | B-07, B-08, and A-01 | CLI launcher starts or attaches                                                                                                                                                                                 | REQ-083, REQ-084                                                     |
| 4     | B-10  | B-09                 | Kernel is a long-lived process                                                                                                                                                                                  | REQ-083, REQ-085                                                     |
| 5     | B-11  | B-10                 | Local socket backend                                                                                                                                                                                            | REQ-062, REQ-084, REQ-085                                            |
| 6     | B-12  | B-11, and A-13       | TUI is a thin client. It holds no agent logic, keeps a bounded transcript, and paints a first frame before the connection completes. This is the surfaces-document S0 exit                                      | REQ-046, REQ-052, REQ-079, REQ-085 through REQ-090                   |
| 7     | B-13  | B-12                 | Client idle memory at most 70 MB, peak at most 110 MB, render rate about 30 per second, kernel growth checked over 200 turns. Budgets come from the B-08 baseline. Do not tighten a budget to make a check pass | REQ-061, REQ-068 through REQ-071, REQ-087, REQ-088, REQ-090, REQ-091 |
| 8     | B-14  | B-12                 | Terminal restored on every exit, and a written remote-auth plan. The plan is not a remote surface                                                                                                               | REQ-010, REQ-022, REQ-072, REQ-078, REQ-098                          |

P5 starts only when this path and the surface conformance suite are green. Until then the protocol is an interface plus a fake peer.

## Path 4. Thin ontology on the same gate (WS-C)

Start when A-13 is green and A-01 exists. C-01 may be drafted earlier. C-03, the constraint engine, waits for both. P1's exit is the existing invariant tests passing unchanged with constraints sourced from the packs.

| Order | Slice | Depends on | Proves                                                                                                                         | Requirements                                |
| ----- | ----- | ---------- | ------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------- |
| 1     | C-01  | B-01, done | Core ontology pack, kept thin, with a prune check                                                                              | REQ-014, REQ-035                            |
| 2     | C-02  | C-01       | Code-workspace pack: File, ReadReceipt, Checkpoint, CommandRun                                                                 | REQ-014, REQ-035                            |
| 3     | C-08  | C-02       | A pack without tests and evals is rejected                                                                                     | REQ-035, REQ-081                            |
| 4     | C-03  | C-01, A-01 | Constraint engine feeds the policy gate from Path 2. Untrusted tools, packs, and plugins are denied until annotated (D-19, R6) | REQ-002, REQ-013, REQ-019, REQ-025, REQ-073 |
| 5     | C-04  | C-03       | The invariant suite from A-13 still passes when constraints come from the ontology                                             | REQ-013, REQ-014, REQ-042                   |
| 6     | C-05  | A-15       | Allow-always approvals are scoped, expire, and are written to the ledger (D-19, R26)                                           | REQ-039                                     |
| 7     | C-06  | H-06, done | Ledger-derived report with an unverified section. False completion is detected                                                 | REQ-011, REQ-023, REQ-043                   |
| 8     | C-07  | C-06       | A session replays from its ledger and the replay verifies                                                                      | REQ-072, REQ-077, REQ-096                   |

## Path 5. Efficiency, trust, and the dogfooding gates (WS-D, WS-E)

These slices are still framework work. They measure and constrain the foundation. They are the remaining dogfooding gates before Stage 10.

| Order | Slice | Depends on                                     | Proves                                                                                        | Requirements                                         |
| ----- | ----- | ---------------------------------------------- | --------------------------------------------------------------------------------------------- | ---------------------------------------------------- |
| 1     | D-03  | A-10                                           | Tool output is capped. No raw multi-thousand-line dump reaches the model                      | REQ-065, REQ-016                                     |
| 2     | D-04  | C-03                                           | Capability catalog is lazy                                                                    | REQ-016, REQ-029                                     |
| 3     | D-05  | D-04                                           | Compaction is deterministic and keeps goal, acceptance, plan, entities, and claims            | REQ-013, REQ-026, REQ-044, REQ-063, REQ-095, REQ-096 |
| 4     | D-01  | C-06                                           | Tokens are attributed in the ledger                                                           | REQ-072, REQ-029                                     |
| 5     | D-02  | D-01                                           | Latency is attributed in the ledger                                                           | REQ-072, REQ-029                                     |
| 6     | D-06  | D-02                                           | Routing has a shadow mode and a global off switch                                             | REQ-031                                              |
| 7     | E-01  | C-03                                           | Projected context carries trust labels. `tool-data` and `external` cannot act as instructions | REQ-018, REQ-008                                     |
| 8     | E-02  | E-01                                           | Claims and observations carry provenance                                                      | REQ-024, REQ-018                                     |
| 9     | E-03  | E-02                                           | Injection suite                                                                               | REQ-008, REQ-018, REQ-048                            |
| 10    | E-04  | E-03                                           | A canary secret is absent from model context and logs                                         | REQ-008, REQ-020                                     |
| 11    | E-05  | E-04                                           | License and data-handling decisions are recorded                                              | REQ-038                                              |
| 12    | D-07  | D-06, and E-03 so the comparison is meaningful | Ontology on and off, five runs, recorded kill criteria                                        | REQ-015, REQ-050, REQ-064                            |

Stage 10, using the agent on real work, waits until every dogfooding gate holds:

| Gate                                        | Requirement | Closed by                                  |
| ------------------------------------------- | ----------- | ------------------------------------------ |
| Zero open P0 core findings                  | REQ-092     | A-13                                       |
| Fault injection green                       | REQ-093     | A-12                                       |
| Invariant suite green and rollback works    | REQ-094     | A-07, A-13                                 |
| Eval smoke stable for five consecutive runs | REQ-095     | H-08 runner, five-run invocation           |
| Long-session context test passes            | REQ-096     | D-05, B-13                                 |
| A full session replays identically          | REQ-097     | C-07                                       |
| No open P0 or P1 interface findings         | REQ-098     | B-14 and `bun verify-interface.ts (removed)` |

## Path 6. Plan only

F-01 writes `docs/surface-backend-plan.md` for tranches S3 through S8 (REQ-047, REQ-049, REQ-053 through REQ-059). Each planned slice names its wave gate and its conformance suite. No application code. D-12 still forbids building those surfaces on this path.

## Walk order on one page

1. Stack gate. H-01 if it fails. H-16 as soon as the gate is green.
2. A-01, then A-02 and A-03, then the rest of Path 2 through A-13.
3. Beside Path 2, after B-06: close B-07, then B-08, and write the baseline.
4. After A-01: B-09, B-10, B-11. After A-13: B-12, B-13, B-14.
5. After A-13: Path 4, then Path 5.
6. Re-read the dogfooding table. Stage 10 starts when every row is closed.
7. F-01 last, as a plan.

H-02, H-03, H-04, H-15, and H-17 proceed whenever their dependencies are green. They do not unblock Path 2, and Path 2 does not wait on them once the stack gate passes.
