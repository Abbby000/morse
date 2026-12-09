# T28 status

Status: DONE

Task: extend eval check context so checks can assert exact workspace file bytes by relative path, then strengthen the T14 smoke tasks with those assertions.

Owned files touched:
- `evals/runner.ts`
- `evals/runner.test.ts`
- `evals/tasks/smoke.ts`
- `.agents/work/status-ses_da57-T28.md` (this file)

## Context shape added

`evals/runner.ts` exports `TaskCheckContext` with three fields. `workspace` is the runner workspace path. `files` is a read-only map from workspace-relative path (forward slashes) to exact file bytes, snapshotted after the run. `fileBytes(relativePath)` returns the bytes for a path, or `undefined` when the run did not produce that path. A missing file reads as absent. It never throws.

`workspaceContextRunner(base, workspace)` wraps a task runner. The base runner calls the task check once with the run result and no context, and the wrapper captures that result. After the base run returns, the wrapper snapshots the workspace and calls the check again with the captured result and the context, then uses the second verdict. A check that needs file bytes fails closed on the first call because the context is absent. A base runner that never calls the check passes its result through unchanged. The main entry point now composes the agent runner through this wrapper. Existing `RunResult` fields are untouched, and one-argument checks keep working because the context argument is optional.

## Smoke task changes

`write-and-verify` in `evals/tasks/smoke.ts` now also requires the exact bytes of `report.txt` to equal the pinned content, on top of the verified status and the recorded mutation. The shell task script writes no file, so its check is unchanged. No file assertion was invented for it.

## Verification (measured)

- `bun test evals/runner.test.ts evals/tasks` passed 15 tests with 0 failures. New tests pin exact bytes for top-level and nested files, missing-file reads as absent, wrong bytes failing, legacy one-argument checks unchanged, a silent runner passing through, and the strengthened `write-and-verify` check directly.
- `bun run eval:smoke` passed 6 of 6 with the strengthened assertions.
- `bun run check` reported zero errors in owned files. The remaining errors are outside owned files. One is the known fault-injection error at line 233. The other appeared in a concurrently edited sdk test file during this session.
- The project formatter reports all three owned code files formatted.
- The lint gate reports no new violations in `evals/runner.ts` or `evals/tasks/smoke.ts` from this change. It reports two violations in `evals/runner.test.ts` that already exist in the committed version of that file. It also reports violations in files owned by concurrent sessions. Those are outside this task.

## Gaps

- The check type in `evals/types.ts` still declares one argument because that file is outside the owned set. Checks that read file bytes accept an optional second argument, which stays valid under that declaration. A future owner of that file can declare the context argument directly and drop the wrapper capture step.
- The context snapshots the whole shared workspace after each run. It is not a per-task diff, so a later task can still read files an earlier task wrote. The strengthened smoke assertions compare exact bytes, so they are not weakened by this.
- Checks run twice when they go through the wrapper. Checks are pure predicates in this suite, so the repeat call is harmless here.
