# Docs index

Start here when you need a file in this folder.
Each entry names the kind of truth the file holds.

## Canonical

These files describe the current code and design.

- [Module map](canonical/module-map.md) owns the directory map and naming rules.
- [Design](canonical/design.md) owns design decisions and the measurements behind them.
- [Headless server](canonical/server.md) owns the server design and port choices.
- [Headless server runtime](canonical/server-runtime.md) owns routes and runtime behavior.
- [Session protocol framing](canonical/adr/0001-session-protocol.md) owns the session protocol decision.
- `canonical/decisions.tsv` owns the append-only decision trail. The test in `scripts/docs.test.ts` checks each row shape.
- [Architecture breakdown](canonical/architecture/README.md) splits the framework into parts that can be built one slice at a time.

## Generated

Do not edit generated files by hand.
Edit the source file.
Then run the generator.

- `generated/generated-status.md` comes from `architecture.json` and `package.json`. The generator is `scripts/generate.ts`.
- `generated/generated-modules.md` comes from `modules.json`. The generator is `scripts/generate.ts`.
- `generated/upgrade-scorecard.md` and the files under `generated/scorecard/` come from `generated/upgrade-scorecard.tsv`. The generator is `scripts/upgrade-score.ts`.

Run `bun run docs:generate` after a manifest change.
Every package and app folder has its own README.
Subfolders in core, connect, ui, and the TUI have a README too.
Read the nearest folder README before you edit code in that folder.
Run `bun scripts/upgrade-score.ts --write` after a scorecard change.

## Plan

This folder records work that is planned but not approved.

- [Framework focus and process plan](plan/framework-focus-and-process.md) owns the focus order and the subagent task list.

## Archive

These files record audit and implementation state at a point in time.
Treat them as history.
Confirm claims in code before you rely on them.

- [Architecture audit](archive/architecture-audit.md)
- [Implementation status](archive/implementation-status.md)
- [Implementation evidence](archive/implementation-evidence.md)
- [Remediation plan](archive/remediation-plan.md)
- [Interface review](archive/interface-review.md)
- [Framework progress](archive/framework-progress.md)
- [Framework foundation](archive/framework-foundation.md)

## Reference

The `reference` folder holds external patterns and studies.
Files there inform choices.
They do not describe this codebase.

## Code maps

Package ownership rules live in [Module map](canonical/module-map.md).
The CLI interior lives under `apps/cli/src/tui`.
That folder holds terminal state, input, shell, and components.
It also holds the `test-harness` folder for fake TTY drivers.
The perf budget checker lives at `scripts/check-perf-budgets.ts`.

Run `bun run docs:check` to check generated files and documented script paths.
