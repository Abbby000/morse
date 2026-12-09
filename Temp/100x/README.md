# Morse 100x - modular design set

This folder is the forward-looking companion to `Temp\00-framework-gap-report.md`.
The gap report says what is missing today. This set says what the framework should
become, how the unfinished pieces split into subagent-sized workstreams, and which
files each workstream creates or edits.

## Reading order

| File                                | What it answers                                                                                  |
| ----------------------------------- | ------------------------------------------------------------------------------------------------ |
| `00-vision.md`                      | What "100x" means, the design laws, and the multiplier model.                                    |
| `01-architecture-layers.md`         | The layered architecture, core data model, and package boundaries.                               |
| `02-deployment-topologies.md`       | How embed, local, server/cloud, hybrid, mesh, and desktop modes compose the same two frameworks. |
| `03-agent-framework-roadmap.md`     | Every unfinished agent-side part, with current evidence, 100x target, and acceptance.            |
| `04-client-framework-roadmap.md`    | The client framework: CLI/TUI first, then web, desktop, mobile, IDE, embed SDK.                  |
| `05-protocol-and-session-fabric.md` | Session/execution protocol, event stream, transports, kernel lifecycle, links, security.         |
| `06-workstreams-and-delegation.md`  | How to split the work across subagents: ownership, prompts, boundaries, acceptance.              |
| `07-file-manifest.md`               | New, edited, moved, and deleted files per workstream.                                            |
| `08-waves-and-dependencies.md`      | Dependency DAG, wave plan, parallel schedule, definition of done.                                |
| `09-assurance-evals-and-slos.md`    | SLOs, perf budgets, eval matrix, conformance matrix, CI gates.                                   |
| `10-risks-and-non-goals.md`         | Risks, kill criteria, non-goals, and the "delusional but buildable" test.                        |

## Status tags used throughout

- `FOUNDATION` - real code and tests exist today (see the gap report for evidence).
- `GAP` - missing today and required for the next wave.
- `TARGET` - designed in detail, buildable once its dependencies land.
- `HORIZON` - ambitious, only after the protocol and kernel are stable.

## Ground rules

1. Every ambition maps to a module, a file, and a gate. No architecture-by-vibes.
2. The protocol is the contract. Clients and hosts may not share agent internals.
3. The kernel owns truth. Clients render and command; they never decide.
4. One policy gate, always present, at every host.
5. Work is sliced so a subagent can own it end to end without touching a neighbor's files.
6. The current codebase is small. These documents deliberately design for 100x growth
   while keeping every slice independently shippable.
