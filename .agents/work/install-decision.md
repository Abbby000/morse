# H-01 decision record: install repair

Date 2026-12-03. Slice H-01, requirements REQ-100 and REQ-103.

## Decision

Do not run `bun install` myself. The incomplete `node_modules` was repaired by concurrent activity between HUMAN GATE 1 and Phase 3. Record the observed repair and verify it with the gate.

## Reason

At Gate 1, `bun run scripts/verify-stack.ts` failed with three package errors, `bun run check` failed at TS2688, `bun run dup` could not find `jscpd`, and `bun test` had 36 failures. At Phase 3 start, `bun run scripts/verify-stack.ts` prints `verify-stack: OK (manifest matches reality)` and `import.meta.resolve` resolves `typescript` and `@types/bun`. Ink and React resolve from their declaring workspace, which is what the checker verifies. `node_modules/.bun/ink@.../package.json` and `node_modules/.bun/react@.../package.json` are now present. No lockfile or root package manifest is dirty.

Running another install would be an unnecessary dependency operation under P7 and could race with the concurrent writer.

## Alternatives considered

1. Run `bun install --frozen-lockfile` as the approved hygiene slice. Rejected because the install is already repaired and the command could race with the concurrent writer.
2. Leave the broken install and proceed with other slices. Rejected because no slice can leave the tree green while the gate fails.
3. Weaken the manifest or checker to make the earlier failure disappear. Rejected by STACK-GROUNDING.md:103 and P4.

## Approval reference

Owner replied `approved` at HUMAN GATE 1 on 2026-12-03. Question 1 at that gate asked for approval of `bun install --frozen-lockfile` with a recommended default of yes. This record uses that approval only for the decision to address the install blocker, not to run a redundant command.

## Evidence

- `bun --version` -> 1.4.4.
- `bun run scripts/verify-stack.ts` -> `verify-stack: OK (manifest matches reality)`, exit 0.
- `bun .agents/work/probes/intake-resolve.ts` -> typescript and `@types/bun` resolve; ink and react are workspace-local and resolve from `apps/cli` as the checker confirms.
- `bun run docs:check` -> generated files ok, 3 pass 0 fail, exit 0.
- `bun run boundaries` -> boundaries ok, exit 0.
- `bun run check` -> exit 1 with missing `createSafePolicy` and `DEFAULT_MAX_OUTPUT_BYTES` exports from `packages/core/src/sandbox`.
- `bun test` -> 531 pass, 29 fail, 29 errors.
- `bun run dup` -> exit 1 with 228 clones.

## Rollback

No repository file was changed by this decision record. No rollback needed. If a later install is required, the exact command is `bun install --frozen-lockfile` and it must be recorded in its own decision row with fresh evidence.

## Unverified

- `bun run check` and `bun test` are not green. The failures are source-level export errors caused by concurrent edits, not by this slice.
- `bun run dup` fails on 228 clones. This is a pre-existing threshold question, not an install question.
