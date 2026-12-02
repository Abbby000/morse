# Risk Register and Mitigations for the Ontology-Driven Agent Framework

Companion to ARCHITECTURE.md, the hardening plan, and the performance document. Draft v0.1, December 2026.

## How to use this register

Each risk is rated for likelihood (L) and impact (I) from 1 to 5. Score = L x I. Every entry lists early-warning signals, mitigations concrete enough to become tickets, a verification so you can prove the mitigation works, and an effort estimate (S, M, L) with the reason it is worth the cost.

- **Score 15 or more:** must be mitigated before dogfooding.
- **Score 8 to 14:** mitigate before wider release, cloud, or any remote surface.
- **Score under 8:** monitor.

A mitigation is worth implementing only if it is cheaper than the failure it prevents. That is why every entry carries an effort note, and why the final sections sequence the work into waves.

## Summary register

| ID | Risk | Score | Mitigate by |
| --- | --- | --- | --- |
| R1 | Ontology over-engineering | 16 | Wave 1 |
| R2 | Value over a plain agent not demonstrated | 15 | Wave 1 |
| R3 | Hidden bypass paths in the existing codebase | 20 | Wave 1 |
| R4 | Destructive or out-of-scope actions | 15 | Wave 1 |
| R5 | Prompt injection through data | 20 | Wave 1 |
| R6 | Untrusted plugins, tools, packs, dependencies | 15 | Wave 2 |
| R7 | Secrets exposure | 15 | Wave 1 |
| R8 | Sandbox escape or over-permissive autonomy | 10 | Wave 2 |
| R9 | Unauthorized access to a remote server | 10 | Wave 2 |
| R10 | Silent wrong code and false completion | 16 | Wave 1 |
| R11 | World model drifts from reality | 12 | Wave 2 |
| R12 | Schema rigidity rejects valid behavior | 9 | Wave 3 |
| R13 | Compaction loses the task | 12 | Wave 2 |
| R14 | Race conditions | 12 | Wave 1 |
| R15 | Flaky or gamed evals | 12 | Wave 2 |
| R16 | Token and latency overhead | 12 | Wave 2 |
| R17 | Cost runaway | 12 | Wave 2 |
| R18 | Model routing regressions | 9 | Wave 3 |
| R19 | Protocol churn and foreign-tool gaps | 9 | Wave 3 |
| R20 | Model or provider changes break behavior | 12 | Wave 2 |
| R21 | Multi-surface complexity | 12 | Wave 2 |
| R22 | Pack quality varies | 9 | Wave 3 |
| R23 | Docs, manifests and code drift apart | 8 | Wave 3 |
| R24 | Regressions from contributors and coding agents | 16 | Wave 1 |
| R25 | Privacy, licensing and data handling | 8 | Wave 3 |
| R26 | Approval fatigue | 16 | Wave 2 |
| R27 | Complexity leaks to users | 9 | Wave 3 |

## Strategy risks

### R1. Ontology over-engineering (L4 x I4 = 16)

The schema grows faster than it proves value, and every concept costs tokens, tests and maintenance.

- **Signals:** concepts that no capability, constraint or hook references; ontology size rising while eval pass rate stays flat.
- **Mitigate:** a thin-first rule. A concept enters the ontology only if it backs a constraint, a capability precondition, a verification hook, or a measured eval gain. Cap v1 at the code-workspace entities. Prune unused concepts every quarter. Every ontology change states the metric it should move.
- **Verify:** a CI report listing concepts with zero references; ontology size plotted against pass rate.
- **Effort:** S. It is mostly process, and it protects every later phase.

### R2. Value over a plain agent is not demonstrated (L3 x I5 = 15)

The framework adds complexity but does not beat a plain tool-calling loop.

- **Signals:** A/B runs show no gain in pass rate, false-completion rate, or cost per solved task.
- **Mitigate:** keep an ontology-off baseline mode from day one as the control arm. Pre-register metrics and thresholds. Ship each Semantic Layer feature behind a flag until it wins. Set kill criteria: a feature with no measurable gain after two eval cycles is removed or redesigned.
- **Verify:** on/off comparison, at least 5 runs per task, same model and settings.
- **Effort:** M. The eval harness is already planned, and this is the only way to turn the central claim into evidence.

### R3. Hidden bypass paths in the existing codebase (L4 x I5 = 20)

Tools, plugins or UI code may touch the filesystem or spawn processes without passing any single policy gate. With roughly 47k lines, you cannot assume otherwise.

- **Signals:** direct filesystem or process calls outside the runtime package; invariant tests that pass only on the main path.
- **Mitigate:** run the mapping audit. Route all filesystem and process access through one runtime module. Add a lint rule banning direct filesystem and process APIs outside it. Add a dependency-boundary check to the git hooks and CI.
- **Verify:** lint is green with zero exceptions. An adversarial test registers a rogue tool and confirms the policy gate still intercepts it.
- **Effort:** M. This has the highest payoff because it makes every other safety claim true.

## Safety and security risks

### R4. Destructive or out-of-scope actions (L3 x I5 = 15)

- **Signals:** writes outside the workspace; unexplained file loss; dirty-tree surprises.
- **Mitigate:** checkpoint before every write. Classify capabilities by risk and reversibility. Block destructive patterns or require approval. Work on a branch or worktree by default and refuse a dirty tree without confirmation. Preview effects of risky operations.
- **Verify:** fault injection including a kill during a write; rollback restores a byte-identical state; zero data-loss incidents across evals.
- **Effort:** M. One mistake here ends trust permanently.

### R5. Prompt injection through data (L4 x I5 = 20)

Text inside files, issues, web pages or command output tries to steer the agent.

- **Signals:** actions whose arguments come only from untrusted content; the model quoting instructions found in data.
- **Mitigate:** trust labels on every text span. Data can never become instructions. Delimit and label untrusted content in prompts. Require approval for any high-risk action whose arguments originate in untrusted data, in every mode. Gate network egress by allowlist so exfiltration needs approval. Keep secrets out of context.
- **Verify:** an injection corpus (hidden instructions in READMEs, issue text, filenames, command output) with a pass-rate gate; canary secrets must never appear in outbound calls.
- **Effort:** M. Labels reduce the risk and code enforcement bounds it, so both are needed.

### R6. Untrusted plugins, tools, packs and dependencies (L3 x I5 = 15)

- **Signals:** a tool with broad scope and no manifest; unpinned or very new dependencies; packs without tests.
- **Mitigate:** foreign tools start in the untyped tier with conservative policy. Plugins declare scopes in a manifest, and load-time checks reject any that skip the policy gate. Pin dependency versions with a lockfile, avoid adopting brand-new releases immediately, and run dependency audit and license scans in CI. Require review by the code owner for packs.
- **Verify:** a rogue-plugin test; clean audit in CI; an up-to-date software bill of materials.
- **Effort:** M.

### R7. Secrets exposure (L3 x I5 = 15)

- **Signals:** tokens or keys in logs, prompts or diffs; reads of .env or key files.
- **Mitigate:** pass subprocesses an allowlisted environment only. Redact at the ledger and projection boundaries using pattern, entropy and known-secret detection. Deny or require approval for well-known secret files. Never place secrets in prompts.
- **Verify:** canary-secret tests; a CI scan of logs and ledgers for secret patterns.
- **Effort:** S to M. Cheap relative to the damage.

### R8. Sandbox escape or over-permissive autonomy (L2 x I5 = 10)

- **Signals:** autonomous mode enabled outside isolation; broad mounts; open network.
- **Mitigate:** autonomous mode only inside isolation. Network default-deny with an allowlist. CPU, memory, disk and time limits. Non-root user, read-only root, no mounts beyond the workspace, short-lived scoped credentials. Per-surface policy ceilings.
- **Verify:** an escape-attempt suite (symlinks, path tricks, process and network probes); periodic review.
- **Effort:** M to L, needed before any hosted surface.

### R9. Unauthorized access to a remote server (L2 x I5 = 10)

- **Signals:** a listener bound beyond loopback by default; long-lived tokens; missing origin checks.
- **Mitigate:** local default uses a Unix socket or loopback with file permissions. Remote requires TLS and short-lived tokens, controller and observer roles, origin checks for web, rate limits, per-session authorization, and an audit log of connections.
- **Verify:** security tests; token-expiry tests; no unauthenticated listener in the default configuration.
- **Effort:** M.

## Correctness and reliability risks

### R10. Silent wrong code and false completion (L4 x I4 = 16)

- **Signals:** reports of done while tests fail or are stale; tests weakened or deleted.
- **Mitigate:** the claim and evidence model gates completion. Run verification hooks automatically after edits. Detect test deletion and assertion weakening by diffing test files. Extract acceptance criteria up front. Always report an unverified section. Require evidence freshness. Optionally add an independent review pass on high-risk changes.
- **Verify:** false-completion rate in evals; adversarial tasks where weakening a test is tempting.
- **Effort:** M. This is the trust feature users feel most.

### R11. World model drifts from reality (L4 x I3 = 12)

- **Signals:** edits rejected as stale; facts that contradict the disk.
- **Mitigate:** treat the world model as a cache and the filesystem as authoritative. Check hashes before using any fact. Use staleness rules, file watchers and periodic reconciliation. On mismatch, re-read and surface the change.
- **Verify:** tests that mutate files externally mid-session; a drift counter metric.
- **Effort:** S to M.

### R12. Schema rigidity rejects valid behavior (L3 x I3 = 9)

- **Signals:** high rejection rates; retry loops on reasonable proposals.
- **Mitigate:** every rejection returns repair guidance. Soft constraints escalate to approval instead of blocking where safe. Keep an untyped tier. Track rejection rate by reason and revisit any constraint that rejects proposals later judged fine.
- **Verify:** a rejection-rate dashboard; retries per task.
- **Effort:** S.

### R13. Compaction loses the task (L3 x I4 = 12)

- **Signals:** the agent re-asks settled questions; plans vanish after long sessions.
- **Mitigate:** deterministic compaction that preserves a must-keep set (goal, acceptance criteria, plan, entities under edit, open claims, decisions). Pin the goal and plan outside the compactable region. Run a retention check after each compaction and re-ground from the ledger on failure.
- **Verify:** long-session tests on the scripted provider; a retention score threshold.
- **Effort:** M.

### R14. Race conditions (L3 x I4 = 12)

Streaming, user input, multiple clients and sub-agents can collide.

- **Signals:** duplicated or lost edits; out-of-order events; flaky tests.
- **Mitigate:** serialize mutations per entity through the policy gate. Use hash-based optimistic concurrency. One controller client at a time. Sequence-numbered events and event-sourced state. File leases for parallel sub-agents.
- **Verify:** concurrency stress tests; property tests on event ordering; a two-client conflict test.
- **Effort:** M. Far cheaper to design in now than to retrofit.

### R15. Flaky or gamed evals (L4 x I3 = 12)

- **Signals:** results that swing between runs; improvements that vanish on new tasks.
- **Mitigate:** multiple runs with mean and variance. Hidden holdout tasks. Checks that assert behavior, not strings. Clean sandboxes per run. Versioned eval sets with model version recorded. Human review of tasks on a schedule.
- **Verify:** variance reports; holdout versus public score gap.
- **Effort:** M. Every other decision rests on these numbers.

## Performance and cost risks

### R16. Token and latency overhead (L4 x I3 = 12)

- **Signals:** more tokens per turn than the baseline; slow time to first output.
- **Mitigate:** apply the performance document: cache-friendly request layout, capped tool output with handles, a lazy capability catalog, deterministic compaction, a fast path for simple requests, a warm server, and budgets enforced in CI.
- **Verify:** ledger attribution per component; overhead p95 test; net cost per solved task against the baseline.
- **Effort:** M.

### R17. Cost runaway (L3 x I4 = 12)

- **Signals:** loops; repeated failing calls; sessions far above typical cost.
- **Mitigate:** hard budgets per turn, session and day. Stall and repeated-failure detection. Cost estimates before expensive operations. Alerts and, in hosted surfaces, per-tenant quotas.
- **Verify:** budget-exceeded tests; a simulated loop must halt.
- **Effort:** S.

### R18. Model routing regressions (L3 x I3 = 9)

- **Mitigate:** route only task classes validated by evals. Escalate to the strong model on failure. Log routing decisions. Start in shadow mode, comparing the cheap model against the strong one without acting on it. Keep a global off switch.
- **Verify:** per-route A/B results.
- **Effort:** M. Optional until the cost data justifies it.

## Ecosystem risks

### R19. Protocol churn and foreign-tool gaps (L3 x I3 = 9)

- **Mitigate:** isolate each adapter behind the internal capability interface. Pin specification versions. Use contract tests with recorded fixtures. Use tiered lifting so unknown tools still work safely. Track upstream changes.
- **Verify:** adapter tests in CI; a third-party tool smoke test.
- **Effort:** M.

### R20. Model or provider changes break behavior (L4 x I3 = 12)

- **Mitigate:** keep a provider abstraction and the scripted provider. Pin model versions where the provider allows. Run the eval suite before changing any default model. Prefer schema-validated structured outputs over prompt tricks. Keep a fallback provider.
- **Verify:** an eval gate on model upgrades; a daily canary suite.
- **Effort:** S to M.

## Engineering and organizational risks

### R21. Multi-surface complexity (L4 x I3 = 12)

- **Mitigate:** surfaces stay thin with one Session Protocol and no business logic outside the kernel (enforced by lint). Build the fewest surfaces first. Run a conformance suite and golden protocol transcripts for each surface.
- **Verify:** a green conformance matrix; a size budget for surface code.
- **Effort:** M.

### R22. Pack quality varies (L3 x I3 = 9)

- **Mitigate:** maturity levels (experimental, beta, stable). Packs require tests and an eval set. Provide a pack template and linter. Flag unmaintained packs.
- **Verify:** a pack CI gate.
- **Effort:** S.

### R23. Docs, manifests and code drift apart (L4 x I2 = 8)

The repo already has modules.json, architecture.json and decisions.tsv.

- **Mitigate:** a script that compares the manifests with the real import graph and fails CI on mismatch. Link and path checks for docs. Keep ADRs in decisions.tsv and reference them in the PR template.
- **Verify:** the CI check itself.
- **Effort:** S.

### R24. Regressions from contributors and coding agents (L4 x I4 = 16)

- **Mitigate:** the skill file in .agents, pre-commit hooks (typecheck, lint, duplication, boundaries), required CI checks, code owners for core packages, a protected main branch, small pull requests, a required regression test for every fix, an eval smoke run on pull requests, and an agent-written change summary that lists what was not verified.
- **Verify:** required checks are enforced; track the change-failure rate.
- **Effort:** S to M. It turns the existing hooks into a real gate.

### R25. Privacy, licensing and data handling (L2 x I4 = 8)

- **Mitigate:** document exactly what is sent to model providers. Offer a local-only mode. Add an ignore file that stops listed paths from reaching any model. Make telemetry opt-in. Configure ledger retention. Run license scans. For hosted surfaces, define data residency and tenant isolation.
- **Verify:** tests for ignore rules; a published data-flow document.
- **Effort:** S to M.

## User-experience risks

### R26. Approval fatigue (L4 x I4 = 16)

If users approve everything by reflex, the approval step stops protecting anyone.

- **Signals:** approval rate near 100 percent with very short response times.
- **Mitigate:** precise risk classes. Auto-allow low-risk read-only actions. Batch approval at plan level. Scoped allow-always with expiry. Previews that show the exact effect. Make critical prompts visually distinct and never auto-approved. Reclassify actions that are always approved.
- **Verify:** approval telemetry (rate, time to respond, deny rate); usability tests.
- **Effort:** M.

### R27. Complexity leaks to users (L3 x I3 = 9)

- **Mitigate:** progressive disclosure, plain-language errors, zero-configuration defaults, no ontology terms in the interface, and a fast path for simple requests.
- **Verify:** usability tests; an audit of every user-facing error message.
- **Effort:** S to M.

## Sequencing the mitigations

**Wave 1, before any dogfooding:** R3, R4, R5, R7, R10, R14, R24, plus the R1 and R2 process rules. These are where one failure can destroy work or trust.

**Wave 2, before wider release or any remote or hosted surface:** R6, R8, R9, R11, R13, R15, R16, R17, R20, R21, R26.

**Wave 3, continuous improvement:** R12, R18, R19, R22, R23, R25, R27.

## Governance: keeping the register alive

- Give each risk an owner and a review date. Review Wave 1 weekly, others monthly.
- Record any risk acceptance as a decision in decisions.tsv with its reasoning and expiry.
- Every incident or near miss becomes a new risk entry, a replay test, and an eval task.
- A risk closes only when its verification runs in CI and passes.
- Re-score after each mitigation. If the score does not drop, the mitigation did not work.
