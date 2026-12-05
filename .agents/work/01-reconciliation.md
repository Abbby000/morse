# 01 Reconciliation (Phase H)

Date 2026-12-03. Branch `refactor/stack-grounding`. Everything here comes from git and files. Earlier notes are treated as claims; see `claim-verification.md`.

## H0 Concurrency

No `.agent/` or `.agents/work/LOCK` existed at intake. Worktree was clean. No `index.lock`. All file mtimes were identical at 04:29:55, consistent with a bulk copy. Three `codex.exe` daemons started at 04:41-04:42 from a `cmd.exe` parent; none writes to this repo. No git activity after 03:53:55 was observed. I created `.agents/work/LOCK` at 04:47:39 with label `SESSION-INTAKE poteto-delegate`. It stays until Gate 1. Inference, not fact: the daemons belong to the harness.

## H1 Situation

| Item                          | Present | Evidence                                                       |
| ----------------------------- | ------- | -------------------------------------------------------------- |
| `.agent/work/`                | No      | The active folder is `.agents/work/`. `.agent/` does not exist |
| `.agents/work/`               | Yes     | Eight files including the earlier agent's notes                |
| `.agents/stack.facts.md`      | Yes     | 61 lines                                                       |
| `.agents/stack.manifest.json` | Yes     | 44 lines                                                       |
| `scripts/verify-stack.ts`     | Yes     | Plus a library and two test files                              |
| `refactor/*` branch           | Yes     | `refactor/stack-grounding` at `80edf3f`                        |
| tag `pre-refactor`            | No      | `git rev-parse -q --verify` exit 1                             |
| tag `handoff-start`           | No      | same                                                           |
| `HANDOFF.md`                  | No      | Neither root nor `.agents/`                                    |

**Base ref used: `ba909fb`.** No tag exists. `merge-base main HEAD` equals `HEAD` because `main`, `origin/main`, `origin/HEAD` and the refactor branch all point to `80edf3f`, so it yields an empty timeline. Reflog shows master was at `ba909fb` when the previous agent left the branch, and `git rev-parse a42ce95^` = `ba909fb`, so that is the first commit's parent. Details in `session-recap.md`.

## H2 Timeline

Fourteen commits from `a42ce95` (2026-12-02T12:18:18+01:00) through `80edf3f` (2026-12-03T03:53:55+01:00), all by `martian_`, and 90 unique changed paths. No uncommitted change existed at intake apart from the LOCK I created. Full ordered list with paths in `session-recap.md`.

## H3 Claim verification

129 material claims were enumerated from the earlier notes. Results, grouped by topic, in `claim-verification.md`. Headline results:

- VERIFIED: toolchain declarations, tsconfig flags, workspaces, hook and CI contents, document folder layout, D-01/D-02/D-05 resolutions.
- CONTRADICTED now: all reported green gates (`verify-stack: OK`, `bun run check` clean, `bun test` 772-809 pass with 0 fail, `dup` exit 0, `docs:check` exit 0); the recorded checker hash; `dist/morse.exe` presence; the clean-versus-dirty and master-versus-main state; the claimed CI `latest` and "no verifier" statements; the existence of four cited evidence files.
- UNVERIFIABLE now: Ink and React exact installed versions and peer range, the TypeScript 7 API probe, all focused test runs, and the owner approval reportedly given for post-discovery slices. No approval artifact exists in the repository, so I cannot treat the notes as proof of it.
- Internal note contradictions: 8 recorded, including F-031 used with opposite meanings and two different tests each called "the single failure".

## H4 Scope audit

Full table in `scope-audit.md`. Summary:

- The two commits that belong to stack discovery, `a42ce95` and `e49ab37`, already changed files outside the authorized list: six design documents, two checker source copies, the skill file, `.agents/README.md`, three checker scripts, CI, lefthook, package.json, decisions.tsv and generated docs.
- Twelve later commits changed production code: a scripted provider, a claim and evidence ledger, acceptance gating in the agent loop, an eval harness, a world model, TUI signal handling, TUI layout, type-ahead input and code highlighting. They are outside "stack discovery only" but are reported by the notes as post-approval slices. The approval itself is unverifiable from the repository.
- Two genuine defects in the committed changes: `apps/cli/src/tui/components/tool-call-model.ts:2` imports a non-existent `toolDetailLimit`, and `bun run docs:check` reports three stale generated files.
- Nothing was reverted. Out-of-scope work is ratified through later slices with tests, as requested.

## H5 Preservation ledger

`preservation.md`: 102 artifacts. KEEP 28, ADOPT 62, ADAPT 12, QUARANTINE 0, SUPERSEDED 0. No deletion recommended. Notable ADAPT items are the stack facts ledger, the manifest, CI, lefthook, package.json, decisions.tsv, tsconfig.json, generated status docs, the three core-loop files and `tool-call-model.ts`.

## H6 Stack re-verification

I followed STACK-GROUNDING.md Section 4 and answered all twelve questions with fresh output. Full record in `stack-reverify.md`.

- `bun --version` -> 1.4.4. `bunx tsc --version` -> Version 7.0.2.
- `bun run scripts/verify-stack.ts` -> exit 1, 3 errors: `typescript is not installed for .`, `ink is not installed for apps\cli`, `react is not installed for apps\cli`.
- The physical `node_modules` is incomplete. Ink and React junctions have only `build/` and `cjs/`; `typescript`, `@types/bun`, `zod` and `string-width` cannot be resolved. I did not install anything.
- `bun run check` fails at TS2688, `bun run dup` cannot find `jscpd`, `bun test` has 36 failures, `bun run docs:check` reports three stale generated files. `bun run boundaries` passes.
- The manifest still matches every declaration in the repo. I did not weaken it or the checker. The checker's failure is a legitimate report of an incomplete install.
- Corrections proposed but not applied: dated rows for F-021, F-024, F-030, F-032, F-033, F-034, F-035; UNVERIFIABLE notes for F-003 to F-005 and F-037; add `isolatedModules: true` to F-012.
- Blocker for your decision: `bun install --frozen-lockfile` is needed to repair the install. P7 forbids it without a decision record and your approval.

## H7 Documents versus reality

`doc-issues.md` now has 24 entries. D-08 through D-24 were added at intake. The most consequential conflicts are protocol timing (D-13), remote-surface timing versus Wave 1 injection work (D-12), P0 gate scope (D-11), fast path versus mandatory verification (D-16), and the risk-wave threshold contradiction (D-19).

Conservative readings until you decide: no remote surface before Wave 1 injection work and Wave 2 authentication and isolation pass; verification stays mandatory for mutating actions; protocol interfaces and protocol stability are separate milestones; eval runs use at least 5 repetitions; boundary checks use the union of both documents' forbidden edges.

### Conformance summary

| Design area                                     | Status  | Evidence                                                                                                                                                                                                                        |
| ----------------------------------------------- | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Architecture two layers, Semantic and Execution | Partial | `packages/core/src/ontology/*` holds a world model and trust labels (`packages/core/src/ontology/types.ts:20-23`; `world-model.test.ts:15`). No ontology registry, constraint engine, projection compiler or pack loader exists |
| Single policy enforcement point                 | Partial | `packages/core/src/capabilities/registry.ts:16-23` registers grants; `agent.ts` gates completion on acceptance evidence. No single choke point covering every action, plugin or adapter is present                              |
| Explicit versioned protocols and contract tests | Not met | No Session or Execution protocol interface with a version handshake exists. `seq`/`turnId` appear only in server event code                                                                                                     |
| Thin client over a local socket                 | Not met | `apps/cli/src/tui/` renders Ink directly; the CLI starts the TUI in-process (`package.json:20`)                                                                                                                                 |
| CLI launcher and long-lived kernel              | Not met | `apps/server/src/main.ts` exists as a separate headless process (`package.json:21`), but no launcher attaches a thin client over a local socket                                                                                 |
| Deterministic core and scripted provider        | Partial | `packages/core/src/providers/scripted.ts` and `scripted.test.ts` exist. No fault-injection suite or invariant-violation suite exists                                                                                            |
| Typed error taxonomy                            | Not met | No shared error taxonomy with model-readable and user-readable messages                                                                                                                                                         |
| Structured ledger, replay and attribution       | Partial | `packages/core/src/verify/verify.ts:9-76` implements an in-memory claim and evidence ledger with stale, refuted and unsupported statuses. No append-only JSONL ledger, replay or token and latency attribution                  |
| Security trust labels                           | Partial | `TrustLabel` and `Provenance` exist at `packages/core/src/ontology/types.ts:20-23`. No injection suite, secret scanning, sandbox plan or remote authentication                                                                  |
| Checkpoints and rollback                        | Not met | No checkpoint module exists in `packages/core/src`                                                                                                                                                                              |
| Loop limits                                     | Partial | Completion gating exists in `agent.ts`; no bounded turns, tokens, cost or repeated-failure guard was found                                                                                                                      |
| Governance manifests, hooks and CI              | Partial | `modules.json`, `architecture.json`, `decisions.tsv`, `lefthook.yml` and CI exist and the stack gate is wired. Generated docs are stale and no manifest-to-code checker was re-verified as passing                              |
| Risk mitigations by wave                        | Not met | No wave gate is mechanized                                                                                                                                                                                                      |
| Performance budgets                             | Not met | No benchmark harness or measured baseline                                                                                                                                                                                       |

## Decision items at Gate 1

1. QUARANTINE: none assigned. No artifact needs isolation before your decision.
2. Deletion recommendations: none.
3. Install repair: approve or decline `bun install --frozen-lockfile` as a hygiene slice with a decision record. Without it, no slice can leave the tree green.
4. Post-discovery approval: the notes claim you approved four slices. The repository has no approval artifact. Please confirm that those slices are ratified, or tell me to plan ratification slices for them.
5. Out-of-scope production changes: ratify through ordinary slices with tests, as requested. This is already in WS-H of the plan.
