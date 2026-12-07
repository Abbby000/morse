# WS-H / F-01 progress audit

Reported by explore subagent `ses_daf6c3469ffegp3WgtulXwJWJ9`, saved by the parent
because the explore session is read-only. Parent re-runs of key commands are
recorded at the bottom as they are done.

Repo: `C:\Users\martian_\Documents\morse_code`. HEAD: `0ce3694`. Working tree
dirty with other sessions' work. Read-only audit; nothing edited, staged, or
reverted.

| ID | Status | Evidence | Recommended next action |
| --- | --- | --- | --- |
| **H-02** | **done** (committed at HEAD) | `apps/cli/src/tui/components/tool-call-model.ts` imports `toolDetailLimit` from `@morse/ui`; helper at `packages/ui/src/tools/details.ts:24`, tested at `packages/ui/src/tools.test.ts:427-430`. `tool-call-model.test.ts:37-48` covers detail limits. `bun test apps/cli/src/tui/components/tool-call-model.test.ts` -> `4 pass, 0 fail, 7 expect() calls`, exit 0. Backlog says "pending" -> stale. | None; optionally mark the row done in `backlog-part-2.md`. |
| **H-03** | **partial / in flight** (uncommitted) | Spec paths predate the docs reorg; actual files are `docs/generated/generated-modules.md`, `docs/generated/generated-status.md`, `scripts/boundary-rules.generated.ts`. `generated-modules.md` staged+unstaged modified, `generated-status.md` staged modified. `bun run docs:check` -> exit 1: `EUNKNOWN: unknown error, uv_spawn` at `scripts/generate.ts:66` (`spawnSync bun fmt ...`). `bun test scripts/docs.test.ts` -> `3 pass, 0 fail`. `scripts/generate.ts:191-193` writes generated files even under `--check`. | Re-run `bun run docs:check` in a writable session, then commit the generated files or record `generated files ok`. Do not hand-edit. |
| **H-04** | **open** | `.agents/stack.facts.md` is clean at HEAD (63 lines) with no dated corrections for F-021, F-024, F-030, F-032..F-035 and no UNVERIFIABLE notes for F-003..F-005 / F-037. Proposed corrections: `.agents/work/stack-reverify.md:46-83`. `bun run scripts/verify-stack.ts` -> `verify-stack: OK (manifest matches reality)`, exit 0. | Append dated correction rows per stack-reverify.md, keep originals, rerun the stack verifier. |
| **H-15** | **done** (committed at HEAD) | Spec path moved: `docs/canonical/decisions.tsv`; checker is `scripts/check-decisions.ts`. No `packages/cli`, `packages/server` or absolute-temp pointers remain. `bun scripts/check-decisions.ts` -> `decision pointers: ok`, exit 0 (one transient crash on first run, exit -1073740791, retry passed). `bun test scripts/check-decisions.test.ts` -> `8 pass, 0 fail`. | None; note the transient crash. |
| **H-17** | **done** (committed at HEAD) | `scripts/check-manifest-sync.ts` and `.test.ts` exist at HEAD (moved in `208972a`). `bun scripts/check-manifest-sync.ts` -> `manifest sync: ok`, exit 0. `bun test scripts/check-manifest-sync.test.ts` -> `4 pass, 0 fail`. Backlog says "pending" -> stale. | None; optionally update backlog. |
| **F-01** | **done** (committed at HEAD) | `docs/surface-backend-plan.md` (268 lines) covers S3-S8, each tranche with a Wave gate section and a Conformance suite section, plus a shared baseline and approval rule. No application code for S3-S8: no `apps/web|desktop|mobile`, no backend conformance test, adapters still codex/local only. | None, or a low-priority follow-up: the plan cites docs that have since moved under `docs/archive/` and `docs/canonical/adr/`. |

Summary counts: done 4 (H-02, H-15, H-17, F-01), partial 1 (H-03), open 1
(H-04), blocked 0.

## Parent re-runs

(appended as each key command is re-run)
