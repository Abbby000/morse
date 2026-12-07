---
name: morse-repo-map
description: Use when you start work in this repo for the first time, when a task crosses packages, when you do not know which folder owns a behavior, or when you need the repo map, gates, and generated-file rules before you edit.
---

# morse repo map

Read `AGENTS.md` at the root first.
Then read the README in the folder you will edit.
Then read the skill for that area.

## What this repo is

morse is a terminal coding agent.
Bun runs it.
TypeScript compiles it.
Core owns the agent loop.
Hosts compose core with adapters.
The CLI is the terminal host.
The server is the headless host.

## The one shape to remember

`createAgent({ deps })` returns an agent.
The host supplies every adapter slot in `deps`.
Core holds no adapter implementations.
Core never imports an app or an adapter.
Adapters import core types.
Hosts import core, adapters, connect, and ui.
UI imports no other `@morse` package.

That shape decides most placement questions.
Wire format belongs in an adapter.
Remote provider formats belong in connect.
Painting belongs in the CLI or in ui presentation data.
Policy belongs in core.
A new host gets a new composition file in its app folder.

## Where things live

| Question                               | Folder                                                                    |
| -------------------------------------- | ------------------------------------------------------------------------- |
| Turn loop, limits, events              | `packages/core/src/agent`                                                 |
| Tool behavior                          | `packages/core/src/tools`                                                 |
| Context budget and compaction          | `packages/core/src/context`, `packages/core/src/agent/model-selection.ts` |
| Host interfaces                        | `packages/core/src/ports`                                                 |
| Session and execution protocols        | `packages/core/src/protocols`                                             |
| Policy gate types                      | `packages/core/src/policy`                                                |
| Run state machine                      | `packages/core/src/kernel`                                                |
| World model and trust labels           | `packages/core/src/ontology`                                              |
| Capabilities and sandbox types         | `packages/core/src/capabilities`, `packages/core/src/sandbox`             |
| Claim and evidence ledger              | `packages/core/src/verify`                                                |
| Codex auth and wire format             | `packages/adapters/codex/src`                                             |
| Filesystem, shell, platform            | `packages/adapters/local/src`                                             |
| Remote providers and saved connections | `packages/connect/src`                                                    |
| Themes, glyphs, markdown data          | `packages/ui/src`                                                         |
| Flags, classic session, TUI            | `apps/cli/src`                                                            |
| HTTP routes and SSE                    | `apps/server/src`                                                         |
| Checks and generators                  | `scripts`                                                                 |
| Evals and fixtures                     | `evals`                                                                   |

Each folder above has a README.
Subfolders in core, connect, ui, and the TUI also have a README.
Read the nearest README before you edit.

## Work order for any task

1. Name the data shape that changes.
   History items, tool calls, session checkpoints, and protocol envelopes are typed values.
   Find the type first.
2. Find the owner folder from the table.
   Read its README and its tests.
3. Make the smallest change in the owner folder.
   Do not fix a core policy bug in the CLI.
   Do not fix a wire bug in core.
4. Run the focused tests.
5. Run the package checks that match the blast radius.
6. Report commands you ran.
   Report commands you skipped and why.

## Gates

Run these from the repo root.

- `bun run check` type-checks packages and scripts.
- `bun test` runs all tests.
- `bun run boundaries` checks imports against `architecture.json`.
- `bun run modules` checks `modules.json` listed files exist.
- `bun run docs:check` checks generated files and documented script paths.
- `bun run docs:generate` regenerates status and module docs.
- `bun run dup` reports duplicated code.

The pre-commit hook runs types, tests, format, size, boundaries, duplication, and docs.
A file over 50 KB fails the size gate.
Split by responsibility before you commit.

## Generated files trap

Do not edit these files by hand.

- `docs/generated-status.md`
- `docs/generated-modules.md`
- `docs/upgrade-scorecard.md`
- `docs/scorecard/*.md`
- `scripts/boundary-rules.generated.ts`

Edit `architecture.json` or `package.json`, then run `bun run docs:generate`.
Edit `modules.json`, then run `bun run docs:generate`.
Edit `docs/upgrade-scorecard.tsv`, then run `bun scripts/upgrade-score.ts --write`.

README files in module folders are not listed in `modules.json`.
That is by design.
The module checker verifies listed files exist.
It tolerates extra README files.

## Doc trap

The test in `scripts/docs.test.ts` scans every markdown file.
Every `scripts/...` path a doc names must exist on disk.
Copy script paths from `docs/generated-status.md`.
Never invent a script name in prose.

Snapshot docs in `docs/` describe a past tree.
Audit snapshots are history.
Confirm claims in code before you rely on them.
Canonical docs are `docs/design.md`, `docs/module-map.md`, `docs/server.md`, and `docs/server-runtime.md`.

## Dirty tree trap

Other agents often edit this tree at the same time.
Run `git status` before you stage anything.
Stage only files your task owns.
Use path-specific commits.
Never use `--no-verify` to bypass a hook.
Record a hook failure that belongs to other work and move on.
