# 06 - Workstreams and subagent delegation

The work splits into workstreams that a single subagent can own end to end: one scope,
one path boundary, one acceptance command, one report.

## Workstream registry

IDs: `P` protocol/kernel, `A` agent, `C` client, `E` assurance, `D` docs.

| ID  | Workstream                      | Owns                                                                  | Depends on        | Parallel-safe with            | Agent type |
| --- | ------------------------------- | --------------------------------------------------------------------- | ----------------- | ----------------------------- | ---------- |
| P0  | Protocol package split          | `packages/protocol/**`, core protocol shim deletion                   | none              | A2, C0 (after types land), E0 | general    |
| P1  | Event stream + journal reader   | `packages/core/src/events/**`, `packages/protocol/src/events.ts`      | P0                | A2, A4                        | general    |
| P2  | Session handler                 | `packages/core/src/protocols/session-handler.ts`, tests               | P0, P1            | A3, A7                        | general    |
| P3  | Session links                   | `packages/protocol/src/links.ts`, `packages/core/src/kernel/links.ts` | P2                | A6 design, C0                 | general    |
| P4  | Kernel process/host             | `packages/core/src/kernel/**`                                         | P1, P2, A1 design | none (serial)                 | general    |
| P5  | Server transport                | `apps/server/src/**`                                                  | P2, P4            | C4 web                        | general    |
| P6  | Auth/scopes                     | `apps/server/src/auth.ts`, `packages/protocol/src/auth.ts`            | P5                | C10                           | general    |
| A1  | Kernel host interface           | `packages/core/src/kernel/host.ts`                                    | A2                | P4                            | general    |
| A2  | Mandatory policy gate           | `packages/core/src/policy/**`, host composition                       | none              | P0, C2                        | general    |
| A3  | Acceptance + ledger persistence | `packages/core/src/verify/**`, agent loop                             | A2, A4, P1        | A7, A8                        | general    |
| A4  | Tools caps/checkpoints          | `packages/core/src/tools/**`, checkpoint                              | A1                | P1                            | general    |
| A5  | Async tools + steering          | `packages/core/src/agent/async/**`                                    | A1, P1            | A7                            | general    |
| A6  | Subagents                       | `packages/core/src/agent/subagent/**`                                 | A5, P3            | A9                            | general    |
| A7  | Memory/ontology                 | `packages/core/src/ontology/**`, context                              | A2                | A3, A5                        | general    |
| A8  | Scoped approvals                | `packages/core/src/agent/approval.ts`, cli approval                   | A2, A3, P1        | C1                            | general    |
| A9  | Routing                         | `packages/core/src/agent/routing/**`                                  | A7, E4            | A6                            | general    |
| A10 | Lazy catalog                    | `packages/core/src/capabilities/**`                                   | A2                | A7                            | general    |
| A11 | Replay driver                   | `packages/core/src/verify/replay.ts`, `scripts/replay.ts`             | A3, P1            | E3                            | general    |
| A12 | Adapter breadth                 | `packages/adapters/**`, `packages/connect/**`                         | A9                | A13                           | general    |
| A13 | Fault injection                 | `evals/fault-injection*`, `evals/invariants.ts`                       | P4, A11           | E3                            | general    |
| C0  | Client contract package         | `packages/client/**`                                                  | P0                | C2, A2                        | general    |
| C1  | TUI thin client                 | `apps/cli/src/tui/**`                                                 | C0, P4            | C2 (different files), A8      | general    |
| C2  | Classic CLI hardening           | `apps/cli/src/classic/**`, `crash.ts`, `signals.ts`                   | P4                | C1 (different files)          | general    |
| C3  | Conformance suite               | `packages/client/src/conformance/**`, `evals/surface-*`               | C0, C1            | E2                            | general    |
| C4  | Web client                      | `apps/web/**`                                                         | C0, C3, P5        | C5 design                     | general    |
| C5  | Desktop client                  | `apps/desktop/**`                                                     | C4, P4            | C6                            | general    |
| C6  | Mobile/IDE surfaces             | `apps/mobile/**`, `apps/ide/**`                                       | C3, C7            | C5                            | general    |
| C7  | Embed SDK                       | `packages/sdk/**`, `examples/**`                                      | C0, A1            | C5                            | general    |
| C8  | Rendering state                 | `packages/client/src/state/**`                                        | C0                | C1                            | general    |
| C9  | Client budgets                  | `scripts/check-perf-budgets.ts`, baselines                            | C1, E2            | C10                           | general    |
| C10 | Client transport security       | `packages/client/src/security/**`                                     | P6                | C9                            | general    |
| C11 | Theming/a11y/i18n               | `packages/ui/**`, surface components                                  | C0                | C8                            | general    |
| E0  | Static gate wiring              | `scripts/check-static.ts`, CI, lefthook                               | none              | P0                            | general    |
| E1  | Conformance matrix              | `evals/surface-conformance*`                                          | C3                | E2                            | general    |
| E2  | Perf harness + baselines        | `scripts/bench-harness.ts`, metrics                                   | C9                | E3                            | general    |
| E3  | Eval matrix + variance          | `evals/runner.ts`, tasks                                              | none              | E4                            | general    |
| E4  | Ontology A/B                    | `evals/ontology-ab.ts`                                                | A7, E3            | A9                            | general    |
| E5  | Security gates                  | `scripts/check-secrets.ts`, auth tests                                | P6, C10           | E0                            | general    |
| D0  | Decisions and status docs       | `docs/canonical/**`, `decisions.tsv`                                  | every wave        | none                          | general    |

## Serial spine vs parallel lanes

**Serial spine** (one owner at a time, never parallelized):

```
P0 -> P1 -> P2 -> P4 -> C1 -> C3 -> C4
```

Everything else fans out around it:

- Lane A (agent wiring): A2, A4, A3, A7, A8, A5, A6, A9.
- Lane C (client): C0, C2, C8, C11, C9, C10, C5, C6, C7.
- Lane E (assurance): E0, E3, E2, E1, E4, E5.
- Lane P (server): P5, P6 after P4.

## The delegation contract

Every subagent prompt includes these sections. No exceptions.

```
1. Repo rules
   - Read AGENTS.md and the nearest README before editing.
   - Read Temp/00-framework-gap-report.md and Temp/100x/<your workstream file>.
2. Workstream identity
   - ID: <P1>
   - Owns: <paths you may create/edit>
   - Forbidden: <paths you may not touch, including shared manifests>
3. Current evidence
   - <file:line facts from the gap report>
4. Target
   - <the design from the roadmap file>
5. Acceptance
   - <exact commands: focused test, typecheck, gate>
   - <behavioral proof, not "it compiles">
6. Report format
   - Status: done | blocked | partial
   - Files: new / edited / moved (exact paths)
   - Evidence: test output or command output
   - Gaps: anything not finished, with why
   - Handoff: interfaces the next workstream needs
```

Rules for prompts:

- **One owner per file.** If two workstreams need the same file, the earlier one exposes
  an interface; the later one edits it after the earlier merges.
- **Shared manifests are serialized.** `architecture.json`, `package.json`, `modules.json`,
  and `scripts/api-snapshot.json` are owned by one workstream at a time (P0 first, then
  C0, then C4). Everyone else returns a proposed patch in their report instead of editing.
- **No drive-by edits.** A subagent that notices an unrelated problem reports it; it does
  not fix it.
- **Evidence over claims.** A report without a command output is not done.
- **Concurrency cap.** At most six implementation subagents at once, and never two on the
  serial spine.
- **In-flight awareness.** If a file is dirty in `git status` and not owned by the
  workstream, treat it as another agent's work and do not touch it.

## Prompt template

```text
You are implementing workstream <ID> in the morse_code repo.

Read first: AGENTS.md, Temp/00-framework-gap-report.md, Temp/100x/<file>.md,
and the nearest README for every folder you touch.

Owns: <paths>
Forbidden: <paths>
Depends on: <IDs> (do not re-implement them; use their interfaces)

Current evidence:
<file:line bullets from the gap report>

Target:
<condensed design>

Acceptance:
1. <focused test command>
2. <typecheck/gate command>
3. <behavioral proof>

Rules: keep the change inside your paths, keep tests next to code, do not weaken tests,
do not edit shared manifests, and report unrelated findings instead of fixing them.

Report: status, files (new/edited/moved), command output, remaining gaps, handoff.
```

## Review subagents

Each implementation wave gets two reviewers that do not share the author's context:

- **Standards reviewer**: repo conventions, boundaries, test integrity, prose.
- **Adversarial reviewer**: tries to falsify the acceptance claim with a different test.

Reviewers are `explore`/`general` agents with a read-only brief. Their output is a list of
findings with file:line and a severity. The author fixes; the reviewer re-checks.

## Handoff protocol

A workstream is complete when:

1. Its acceptance commands pass on the working tree.
2. It writes a `Handoff` section naming the interface it exposes and the exact files the
   next workstream should read.
3. The parent updates `Temp/100x/08-waves-and-dependencies.md` status.
4. No owned file is left dirty for someone else to guess about.
