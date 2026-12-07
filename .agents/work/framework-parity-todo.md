# Framework parity todo

Goal: bring the morse agent framework to parity with the design docs, one
verifiable slice at a time, committing and pushing each slice on its own.

Parity means, together:

- `docs/framework-foundation.md` paths 1–6 completed in order (WS-H hygiene,
  WS-A execution foundation/P0, WS-B protocol remainder, WS-C thin ontology,
  WS-D efficiency + WS-E trust, F-01 plan-only for S3–S8).
- `.agents/work/parity-tracker.md` open rows closed with evidence:
  ontology/world-model constraints, compatibility adapters, protocol
  envelope v1, full 10-step PEP sequence, status branch/cost, plan display.
- P0 exit held: invariant suite (A-13) green, fault injection (A-12) green,
  rollback (A-07) green, eval smoke stable for five runs. No row is done
  without a command output recorded.

## Concurrency protocol (another agent shares this tree)

- No worktrees. One shared checkout on `main`. Never stash, revert, reset,
  or format the other agent's files.
- Before editing and before committing: `git status --short`, `git log`,
  `git fetch origin`. Stage only paths this session owns.
- Paths owned by the other agent (snapshot 2026-12-06, recheck each time):
  `packages/core/src/agent/*`, `packages/core/src/tools/*`,
  `packages/core/src/providers/*`, `apps/cli/src/approve*`,
  `apps/cli/src/tui/*`, `packages/ui/src/*`, `scripts/upgrade-score.ts`,
  `scripts/verify-interface.ts`, `docs/*` edits, untracked README/skill files.
  In flight there: typed-error work, capability gate, rogue-adapter test.
- Commit in plain English per `.agents/skills/commit-messages/SKILL.md`
  (no slice codes in the subject), then push to `origin main` in the same
  turn. Never force-push. If `main` is behind and the tree carries the
  other agent's uncommitted work, do not rebase over it: commit only own
  paths, try the push, and record the divergence instead of forcing sync.
- Never `--no-verify`. If a gate fails on the other agent's area, record it
  and pick a disjoint slice.

## Todo in order

### 1. Finish WS-A — execution foundation (P0)

- [x] A-06 exact/anchored edit, zero-or-many matches is an error.
      Gate: edit tests. Verified 2026-12-07: 10 pass.
- [x] A-07 checkpoint before every mutation, one-command rollback.
      Gate: checkpoint tests. Verified 2026-12-07: 5 pass.
- [x] A-09 turn/token/cost/repeated-failure limits each trip.
      Gate: agent loop tests. Verified 2026-12-07: 11 pass.
- [x] A-11 abort during provider call and tool call stops work.
      Gate: agent loop tests. Verified 2026-12-07: 7 pass.
- [x] A-12 fault-injection suite green (malformed calls, dropped streams,
      killed writes). 2026-12-07: ledger boundary added, 7 pass.
- [ ] A-14 mutations on one entity serialized. Gate: journal tests.
      Lock exists and is tested (9 pass) but no production mutation path
      calls it; agent.ts is dirty in another session. Stays open.
- [x] A-15 typed errors with model- and user-readable messages.
      Landed `8bb7166`/`c69e0fe`; errors tests 4 pass.
- [x] A-16 rogue adapter denied at the policy gate.
      Landed `cb0554e`; rogue-adapter tests 3 pass.
- [x] A-17 structured plan validated before execution. Gate: plan tests.
      Verified 2026-12-07: 7 pass.
- [x] A-13 invariant violation suite green + five-run eval smoke stable.
      This closes P0 (REQ-092–REQ-095). 2026-12-07: invariants 23 pass;
      eight consecutive smoke runs 4 pass, 0 fail; P0 exit conditions hold.

### 2. Finish WS-B — protocol and process model

- [ ] B-12 TUI thin client landed as its own commit (implemented, focused
      gate green per `state.md`; no commit on `main` yet).
- [ ] B-13 client memory/render budgets landed (`scripts/check-perf-budgets.ts`
      exists; commit pending B-12).
- [ ] B-14 terminal restored on every exit + written remote-auth plan
      (`docs/security-plan.md` absent; plan only, no remote surface).
- [ ] B-05 follow-up: verify MCP/LSP against official specs for a chosen
      version, or record deliberate non-adoption in the ADR.

### 3. WS-C — thin ontology on the same gate (after A-13)

- [ ] C-01 core ontology pack, C-02 code-workspace pack, C-08 pack gate.
- [ ] C-03 constraint engine feeding the PEP; untrusted tools denied
      until annotated.
- [ ] C-04 invariant suite passes unchanged with ontology-sourced constraints.
- [ ] C-05 scoped, expiring allow-always approvals written to the ledger.
- [ ] C-06 ledger-derived report with unverified section.
- [ ] C-07 session replay from ledger verifies.

### 4. WS-D efficiency + WS-E trust (dogfooding gates)

- [ ] D-03 tool output capped before it reaches the model.
- [ ] D-04 lazy capability catalog.
- [ ] D-05 deterministic compaction keeping goal/plan/entities/claims.
- [ ] D-01 token attribution and D-02 latency attribution in the ledger.
- [ ] D-06 model routing shadow mode with global off switch.
- [ ] D-07 ontology on/off comparison, five runs, kill criteria recorded.
- [ ] E-01 trust labels on projected context (`tool-data`/`external`
      cannot act as instructions; world-model projection exists).
- [ ] E-02 provenance on claims and observations.
- [ ] E-03 prompt-injection suite (`evals/injection.test.ts` absent).
- [ ] E-04 secret canary absent from model context and logs.
- [ ] E-05 license and data-handling decisions recorded.

### 5. WS-H hygiene leftovers

- [ ] H-02, H-03, H-04, H-15, H-17 (H-01 and H-16 done). Recheck each
      against HEAD before starting; backlog status column is stale.

### 6. Plan only

- [ ] F-01 `docs/surface-backend-plan.md` for S3–S8. No application code.
      Remote surfaces stay blocked by D-12 until Wave 1 and Wave 2 pass.

### Decisions to record when their slice comes up

D-11, D-12, D-13, D-16, D-19 block framework claims; D-08–D-24 readings in
`.agents/work/doc-issues.md`. Protocol version policy before a second
surface uses ADR version 1.0.0.

## Progress log

- 2026-12-06: goal and this todo created. Baseline: local `main` ahead 1
  (other agent), behind 2 (`4113f0b`, `b3fd20c`); large dirty tree owned by
  the other agent per the snapshot above.
- 2026-12-06: first own slice is the stale-pointer repair in
  `docs/decisions.tsv` plus a root pointer checker and test. Disjoint from
  the other agent (typed errors, capability gate, rogue adapter, CLI/TUI/UI
  work). Checker, focused tests, type check, boundaries, docs check, and
  stack gate all pass. Commits are path-limited; push waits on syncing with
  `origin/main` without rebasing over the other agent's uncommitted work.
- 2026-12-06: both commits attempted and blocked by the pre-commit hook,
  never bypassed. Blockers, all outside this session's files: connect TUI
  tests timing out under parallel load; the other agent's in-flight plan
  test failing type check (`plan` not yet in `RunOptions`); the manifest
  test waiting on its worker. Retry when type check is green on the tree,
  the manifest checker exists, and load has subsided. Local `main` was
  ahead 2, behind 3 at that point; no force-push, no rebase over dirty
  work.
- 2026-12-06: swarm of five subagents launched on disjoint slices
  (manifest sync, secret canary, injection suite, MCP/LSP verification,
  surface plan draft). Workers create files only; commits stay with the
  parent, path-limited per slice.
- 2026-12-06: swarm results verified by the parent re-running the gates:
  manifest sync PASS (4 tests, checker ok, 28 real paths exist; bare
  filenames in modules.json stay covered by the modules script); secret
  canary PASS (3 tests, CLI ok, leak probe exits 1; CLI scans in-process
  sample blocks only, limits stated in its header); surface plan draft
  PASS (6 tranche rows S3–S8, each with wave gate and conformance suite).
  Injection suite still running at that point. Type gate green again
  (377 files) after the other agent's plan types landed in their tree.
- 2026-12-06: MCP/LSP verification PASS (parent-checked draft,
  `.agents/work/mcp-lsp-followup-draft.md`): official specs fetched for
  MCP 2026-07-28 and LSP 3.18; recommendation is adopt-later as adapter
  inputs (MCP stdio client first, LSP narrow read-only bridge), neither
  as the base session protocol. ADR update itself stays a later slice.
- 2026-12-06: injection suite PASS (parent re-run: 17 pass, 0 fail;
  13 delivered cases, 4 blocked cases recorded with exact missing
  ontology exports). First two commits landed hook-green: `1e8a0ae`
  (this todo) and `7de4532` (decision pointers). The other agent landed
  their typed-errors slice as `8bb7166` in the same window.
- 2026-12-06: remaining five commits ready but blocked: the other agent
  tightened `tsconfig.json` in their uncommitted tree (+4 lines), which
  fails the type gate tree-wide (70+ errors, none in this session's
  files). Retry the five path-limited commits (manifest sync, secret
  canary, injection suite, both drafts) plus push as soon as their
  migration lands and `bun run check` is green again. Local `main`:
  ahead 5, behind 7 at that point; no force-push, no rebase over dirty
  work.
- 2026-12-06: blocker narrowed further. The other agent rebased and
  synced `main`; three commits were pushed (`733e454`, `c7c8ca9`,
  `c69e0fe`). Type gate is green again (388 files). The remaining hook
  blocker is their in-flight stack slice: `package.json` (staged and
  unstaged edits) aliases `typescript` to `@typescript/typescript6@^6`
  and adds `@typescript/native` at 7.0.2, while the committed stack
  manifest still expects `typescript` 7.0.2, so the stack verifier
  fails. Their manifest update lands with that slice; do not edit the
  manifest or reinstall over them. Also queued: the B-14 draft, the
  ledger design draft, the license checker, and the 36-file
  `docs/canonical/architecture/` tree (docs check green).
- 2026-12-06: the other agent rebased and synced `main`; the three
  landed commits were pushed (`733e454` todo, `c7c8ca9` decision
  pointers, `c69e0fe` their typed errors; push exit 0). B-14 draft PASS
  and parent spot-verified (12 exit paths audited; REPL second-Ctrl+C
  `process.exit(130)` bypass found). D-01/D-02 design PASS and
  spot-verified (slices point at a nonexistent journal path; compaction
  usage needs a `purpose` field; no injectable clock exists). License
  checker PASS and parent-verified (E-05, 5 tests, `licenses: ok`;
  first-party packages excepted by exact name; stale `@morse/cli`
  junction noted). Both type gates green again while the other agent's
  plan/pep types land in their tree; retrying the queued commits.
- 2026-12-06: Architecture tree extended per owner request: async +
  steer tool calling design, ontology-vs-traditional rationale, the
  separate `05-clients/` folder (CLI/web/desktop, transport/security,
  rendering, conformance), session links clarified (links can start
  and watch sessions and route user tasks to main or any session;
  links fetch data between peers), and subagents clarified (a new
  session started under the main session, customized by the parent,
  reporting directly back; thin by reusing session creation, links,
  async handles, the policy gate, and the ledger). Docs check green.
- 2026-12-06: repo cleanup audit written
  (`.agents/work/repo-cleanup-audit.md`): every root file classified;
  no stale root files to remove — root checkers are the landed
  convention (six pairs, three ours queued, three the other agent's),
  and moving them would break recorded slice acceptance commands.
  Commits remain blocked only by the other agent's in-flight stack
  slice (typescript alias vs committed manifest). Queue is ready to
  run path-limited plus push the moment the stack verifier passes.
- 2026-12-07: parity audit round in this checkout (three sessions share
  the tree). Reports under `.agents/work/audits/`: ws-a (9 done, A-14
  partial), ws-b (B-05 content done uncommitted; B-12/B-13/B-14 partial),
  ws-c (C-01/02/08 done at slice scope; C-03/04/05/06/07 partial),
  ws-de (D-02/D-03/E-01 done; D-01/D-05/E-03/E-04/E-05 partial;
  D-04/D-06/D-07/E-02 open), ws-hf (H-02/H-15/H-17/F-01 done; H-03
  partial; H-04 open). Parent re-ran the A gate: 62 pass over six WS-A
  test files; recovery+journal 16 pass; three fresh smoke runs 4 pass/0
  fail (eight stable with the audit's five), so A-13's P0 exit is
  recorded. Parent added the missing A-12 ledger-boundary fault:
  fault-injection 7 pass. A-14 stays partial (the per-entity lock has no
  production caller; agent.ts is dirty in another session). verify-stack
  reports 2 errors from the in-flight TypeScript 6 migration (manifest
  vs install), so stack-gated rows wait for it to land.
