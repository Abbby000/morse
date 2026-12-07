# Repo cleanup audit — root files (2026-12-06)

Question: are there stale or unstable files in the repo root, and do the
uncommitted changes deserve committing? Method: inventory every root
file, classify by owner and purpose, delete nothing that belongs to
the other agent's in-flight work.

## Root inventory verdict: no stale files to remove

Tracked core config (keep): `.gitattributes`, `.gitignore`,
`.jscpd.json`, `architecture.json`, `bun.lock`, `eslint.config.mjs`
(untracked, other agent), `lefthook.yml`, `modules.json`,
`package.json`, `README.md`, `tsconfig.json`, `tsconfig.scripts.json`,
`test-integrity-baseline.json`.

Root checkers are the established convention, not clutter. The landed
test-integrity gate set the pattern (checker + test + baseline at
root); five more pairs followed the same shape:

- Ours, verified, awaiting commit: `check-licenses.*`,
  `check-manifest-sync.*`, `check-secret-canary.*`.
- Committed already: `check-decisions.*`, `check-test-integrity.*`.
- Other agent's in-flight work (do not touch): `check-pack-evals.*`,
  `check-report.ts`, `replay.*`, `AGENTS.md` (the repo guide).

Moving checkers under `scripts/` was considered and rejected: slice
specs record acceptance commands at root (`bun check-licenses.ts`),
the landed precedent is root-level, and the other agent is actively
adding more root checkers. A move now breaks contracts and churns
their WIP for no functional gain.

Modified tracked root files all belong to the other agent's stack
slice: `package.json`/`bun.lock` (typescript alias swap, staged and
unstaged), `tsconfig.json` (tightened flags), `lefthook.yml`,
`README.md`. Their landing is also the commit blocker: the stack
verifier expects `typescript` 7.0.2 (committed manifest) but the
in-flight `package.json` aliases `typescript` to
`@typescript/typescript6@^6` (installed 6.0.2), so
`bun run scripts/verify-stack.ts` exits 1 and every commit hook fails
at the stack gate. No reinstall was run over their tree; the recorded
install decision warns against racing installers.

Non-root untracked tool binaries under `.agents/` are ignored local
artifacts, not repo content. `.agents/work/generate-plan.ts` is
untracked with an unknown owner; left untouched.

## Useful changes awaiting commit (all verified locally)

Manifest sync, secret canary, license checker, injection suite, the
MCP/LSP draft, the surface-plan draft, the B-14 draft, the ledger
design draft, the 45-file `docs/canonical/architecture/` tree, and this audit
plus the parity todo itself. Each passes its focused gates (37 checker
tests green in one sweep; docs check green; types green at 388 files).
They land as path-limited modular commits plus push as soon as the
stack verifier passes — no `--no-verify`, no force-push, no rebase
over the other agent's dirty tree.
