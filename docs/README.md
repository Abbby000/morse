# Docs index

Start here when you need a file in this folder. Each entry names the kind of truth the file holds.

## Canonical

`module-map.md` owns the directory map and the naming rules. `design.md` owns design decisions and their measurements. `server.md` owns the headless server design. `server-runtime.md` owns server runtime notes. `adr/0001-session-protocol.md` owns the session protocol decision. `decisions.tsv` owns the append only decision trail and `scripts/docs.test.ts` checks its row shape.

## Generated

Do not edit generated files by hand. `generated-status.md` comes from `architecture.json` and `package.json`. `generated-modules.md` comes from `modules.json`. `upgrade-scorecard.md` and the files under `scorecard/` come from `docs/upgrade-scorecard.tsv` through `scripts/upgrade-score.ts`. Run `bun run docs:generate` after a manifest change. The generator lives at `scripts/generate.ts`.

## Snapshots

These files record audit and implementation state at a point in time. Treat them as history and confirm claims in code before you rely on them. The snapshots are `architecture-audit.md`, `implementation-status.md`, `implementation-evidence.md`, `remediation-plan.md`, `interface-review.md`, `framework-progress.md`, and `framework-foundation.md`.

## Reference

The `reference` folder holds external patterns and images used during design. Files there inform choices and do not describe this codebase.

## Code maps live with the code

Package ownership rules live in `module-map.md`. The CLI interior lives under `apps/cli/src/tui` with terminal state, input, shell, components, and the `test-harness` folder for fake TTY drivers. The perf budget checker lives at `scripts/check-perf-budgets.ts`.
