# morse agent guide

Read this file first when you start work in this repository.
It tells you where to go.
It tells you what to touch.
It tells you what not to touch.

## Start here

1. Read the README in the folder you will edit.
2. Read the skill for that area in `.agents/skills/`.
3. Read the tests next to the code you will change.
4. Make the smallest change that solves the task.
5. Run the focused tests first.
6. Run `bun run static` before you declare work done. It runs every gate CI runs (types, lint, hygiene, boundaries, modules, cycles, dead code, secrets, test integrity, licenses, manifest, decisions, size, duplication, docs, format, audit). Run `bun test` too when the change is broad.

## Folder map

| Folder                    | Owns                                                           | Read first                          |
| ------------------------- | -------------------------------------------------------------- | ----------------------------------- |
| `packages/core`           | Agent loop, tools, context, ports, protocols, policy, kernel   | `packages/core/README.md`           |
| `packages/connect`        | Remote providers, saved connections, credential refs, store    | `packages/connect/README.md`        |
| `packages/ui`             | Theme tokens, markdown parsing, text layout, tool presentation | `packages/ui/README.md`             |
| `packages/adapters/codex` | Codex auth, model catalog, request encoding, SSE               | `packages/adapters/codex/README.md` |
| `packages/adapters/local` | Filesystem, shell runner, platform, file session store         | `packages/adapters/local/README.md` |
| `apps/cli`                | Terminal entry, args, classic session, Ink TUI, approvals UI   | `apps/cli/README.md`                |
| `apps/server`             | HTTP and SSE server, sessions, checkpoints                     | `apps/server/README.md`             |
| `scripts`                 | Checks, generators, live probes                                | `scripts/README.md`                 |
| `evals`                   | Eval runner, fixtures, fault injection, surface harness        | `evals/README.md`                   |
| `docs`                    | Design docs, audit snapshots, generated status                 | `docs/README.md`                    |

Every folder in the table has a README.
Subfolders in `packages/core/src`, `packages/connect/src`, `packages/ui/src`, and `apps/cli/src/tui` also have a README.
Read the subfolder README before you edit files in that subfolder.

## Skills

Skills hold the deep rules for each area.
Load the skill that matches your task.

| Skill                  | Use when you touch                                                                   |
| ---------------------- | ------------------------------------------------------------------------------------ |
| `morse-repo-map`       | You are new to the repo. Any task that crosses packages.                             |
| `morse-core-agent`     | Agent loop, tools, context, compaction, approvals, checkpoints.                      |
| `morse-core-framework` | Ports, protocols, policy, kernel, ontology, capabilities, sandbox, verify.           |
| `morse-cli`            | Args, TUI state, slash commands, classic renderer, hot reload.                       |
| `morse-server`         | Routes, sessions, auth, SSE streams, checkpoints over HTTP.                          |
| `morse-release`        | Version numbering, coordinated train, silent in-flight patches, tagging, publishing. |
| `morse-connect`        | Remote providers, connection store, credentials, model catalog.                      |
| `morse-ui`             | Themes, glyphs, markdown parsing, bars, tool presentation data.                      |
| `morse-adapters`       | Codex wire format, Codex auth, local filesystem, shell runner.                       |
| `verification`         | You need the smallest proof for a change.                                            |
| `dirty-worktree`       | The tree has edits you did not make.                                                 |

## Static gates

`bun run static` is the one command agents run before declaring done; lefthook runs the same gates on commit and CI runs `static` plus `bun test`. Each gate is one script in `scripts/` (see `scripts/README.md`). The diff must stay inside the size budget (`scripts/check-diff-size.ts`) and carry same-package test changes (`scripts/check-test-accompaniment.ts`); the public surface (exports, CLI flags, server routes) is pinned in `scripts/api-snapshot.json`. Host-side branch protection for `main` is specified in `docs/canonical/branch-protection.md`. New modules start from `bun run new-module <path>` so structure is templated, not invented.

Legacy debt sits in baseline files (`scripts/oxlint-baseline.json`, `scripts/hygiene-baseline.json`, `scripts/knip-baseline.json`, `scripts/cycle-baseline.json`, `scripts/test-integrity-baseline.json`). Counts can only shrink. Never raise a baseline count to make a gate pass; fix the violation, or shrink the baseline with the checker's `--write` mode after fixing. Escape hatches need a reason: `eslint-disable-next-line <rule> -- because…` and `// typed-ok: …`. Blanket disables and `@ts-*` directives fail.

Known deferred flag: `exactOptionalPropertyTypes` (66 errors when measured). Enable it only with the fixes in the same change.

## Hard rules

- Core never imports an app or an adapter. Hosts compose core with adapters.
- Package imports obey `architecture.json`. Run `bun run boundaries` to check.
- Do not edit generated files by hand. Edit the source, then run the generator.
- Do not invent a script path in a doc. The doc test checks every `scripts/...` path.
- Read `docs/generated/generated-status.md` for the full script list. Regenerate it with `bun run docs:generate`.
- Keep tests with the code they test. A bug fix needs a test that fails before the fix.
- Do not weaken or delete a test to get green.
- Stage only the files your task owns. This tree often has concurrent edits.
