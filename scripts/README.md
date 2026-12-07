# scripts

This folder holds checks, generators, and live probes.
Scripts support the packages.
Packages never import scripts.

## Start here

| Task                    | Read first                                                      |
| ----------------------- | --------------------------------------------------------------- |
| Generated docs          | `generate.ts`                                                   |
| Boundaries              | `check-boundaries.ts`, `boundary-rules.generated.ts`            |
| Module layout           | `check-modules.ts`                                              |
| File size gate          | `check-size.ts`                                                 |
| Hygiene gate (staged)   | `check-hygiene.ts`                                              |
| Lint ratchet            | `check-lint.ts`, `eslint-baseline.json`, `oxlint-baseline.json` |
| Import cycles           | `check-cycles.ts`, `cycle-baseline.json`                        |
| Dead code (knip)        | `check-deadcode.ts`, `knip-baseline.json`                       |
| Secret patterns         | `check-secrets.ts`                                              |
| Baseline helpers        | `baseline.ts`                                                   |
| All static gates        | `check-static.ts` (`bun run static`)                            |
| Changed-file listing    | `changed-files.ts`                                              |
| Diff size budget        | `check-diff-size.ts`                                            |
| Test accompaniment      | `check-test-accompaniment.ts`                                   |
| Public-surface snapshot | `check-api-snapshot.ts`, `api-snapshot.json`                    |
| Burn-down record        | `check-burndown.ts`, `burndown.json`                            |
| Hook presence           | `check-hooks.ts`                                                |
| Module scaffolder       | `new-module.ts`                                                 |
| Font and glyph gate     | `check-font.ts`                                                 |
| Perf budgets            | `check-perf-budgets.ts`                                         |
| Doc path and shape test | `docs.test.ts`                                                  |
| Upgrade scorecard       | `upgrade-score.ts`                                              |
| Server smoke test       | `smoke-server.ts`                                               |
| Stack facts             | `verify-stack.ts`, `verify-stack-lib.ts`                        |

Live probes sit in files that start with `verify-`.
Some probes need a Codex login or a provider key.
Read the file header before you run one.
Say in your report when a probe needs credentials you do not have.

## How to change code here

Keep each script to one job.
A check script exits nonzero on failure.
A generator writes files and prints what it wrote.
A probe prints what it measured.

Edit `generate.ts` when generated doc text must change.
Then run `bun run docs:generate`.
Never edit `docs/generated/generated-status.md` or `docs/generated/generated-modules.md` by hand.
Never edit `scripts/boundary-rules.generated.ts` by hand.

Edit `upgrade-score.ts` when scorecard text must change.
Then run `bun scripts/upgrade-score.ts --write`.
The scorecard source is `docs/generated/upgrade-scorecard.tsv`.

Keep script paths real in docs.
The test in `docs.test.ts` fails when a doc names a missing script file.
Type-check scripts with `bun run check:scripts`.

## Tests

```
bun test scripts/docs.test.ts
bun run docs:check
bun run check:scripts
bun run boundaries
bun run modules
```

Run `bun run docs:check` after any doc or manifest change.
Run `bun run static` before declaring script changes done.

Baseline files record legacy violation counts per file and rule. A gate fails when a count grows or appears; counts only shrink. Record shrinkage with the checker's `--write` mode (lint, cycles, dead code) or `--write-baseline` (hygiene). Never raise a count to pass a gate.
