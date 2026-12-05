# Verification record

Framework session, 2026-12-05. Every command below was run and output read.

## Final gate at the workstream boundary, 2026-12-05

| Command                           | Exit | Result                                                   |
| --------------------------------- | ---: | -------------------------------------------------------- |
| `bun test`                        |    0 | 842 pass, 0 fail, 122 files, 3950 assertions             |
| `bun run check`                   |    0 | No type errors in 332 files, then `check:scripts` passes |
| `bun run scripts/verify-stack.ts` |    0 | `verify-stack: OK (manifest matches reality)`            |
| `bun run boundaries`              |    0 | `boundaries ok`                                          |
| `bun run docs:check`              |    0 | generated files ok, 3 pass, 0 fail                       |

Pre-commit hook suite passed on every framework commit (B-01 through B-08 and the DOC commits), including `size`, `format`, `boundaries`, `docs`, `stack`, `dup`, `types` and `tests`.

Before implementation, each test file was run with its implementation absent and failed with `Cannot find module`, which is the right reason.

Not run: `bun install` or any dependency command, `bun run build`, the benchmark run beyond the self-check, and the official specification fetches for MCP and LSP.

## Focused gates, resumed session 2026-12-05 (B-12 and B-13)

- B-12 Make the TUI a thin client: `bun test apps/cli/src/tui/client.test.tsx` -> 2 pass, 0 fail, 3 assertions; `bun run check` -> clean at 343 files; `bun run scripts/verify-stack.ts` -> OK; `bun run boundaries` -> ok; `bun run docs:check` -> ok; `bun check-runtime-confinement.ts --client` -> not present in this workspace.
- B-13 Enforce client memory and render budgets: `bun test check-perf-budgets.test.ts` -> 2 pass, 0 fail; `bun check-perf-budgets.ts --metric client-idle-rss,client-peak-rss,render-rate` -> exit 0; `bun run check` -> clean at 346 files; `bun run scripts/verify-stack.ts` -> OK; `bun run boundaries` -> ok; `bun run docs:check` -> ok.

Full pre-commit hook status for the pending resumed-session commits: the B-12 slice commit did not land after repeated attempts; the full-suite `tests` hook failed on the flaky streaming markdown test (`apps/cli/src/tui/components/markdown.test.tsx`, concurrent-writer WIP). Standalone full-suite `bun test` runs were green.

## Framework test evidence

| Command                                                  | Exit | Result                                  |
| -------------------------------------------------------- | ---: | --------------------------------------- |
| `bun test packages/core/src/protocols`                   |    0 | 20 pass, 0 fail, 56 assertions, 4 files |
| `bun test evals/golden-transcripts.test.ts`              |    0 | 3 pass, 0 fail, 11 assertions           |
| `bun test evals/surface-conformance.test.ts`             |    0 | 5 pass, 0 fail, 10 assertions           |
| `bun test scripts/bench-harness.test.ts`                 |    0 | 4 pass, 0 fail, 8 assertions            |
| `bun test packages/core/src/protocols/session.test.ts`   |    0 | 4 pass, 0 fail, 32 assertions           |
| `bun test packages/core/src/protocols/execution.test.ts` |    0 | 5 pass, 0 fail, 9 assertions            |
| `bun test packages/core/src/protocols/schema.test.ts`    |    0 | 6 pass, 0 fail, 8 assertions            |
| `bun test packages/core/src/protocols/handshake.test.ts` |    0 | 5 pass, 0 fail, 7 assertions            |
