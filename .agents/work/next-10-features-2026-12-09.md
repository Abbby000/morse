# Next 10 features (2026-12-09)

## Conclusion on the parity goal

Parity is **not complete**. The goal was to bring the framework to parity with the
design docs, one verifiable slice at a time, without conflicting with the other
sessions sharing this checkout.

Verified and recorded this run: A-12 (ledger-boundary fault), A-13 (P0 exit,
eight stable smoke runs), D-01 (per-purpose usage), D-03 (default output cap),
D-06 (shadow routing wrapper, provider and manager opt-in), E-02 (provenance on
claims and observations, plus agent-side recording), E-04 (canary scanner over
captured files, scripted-run scan, static gate), C-04 (invariant 13
parameterized over both PEP sources), C-07 (journal fold cross-checked with the
ledger replay), C-08 (pack gate wired into static), B-13 (metrics baseline),
B-14 (plan corrections), E-05 (license and data-handling decision rows).

Still partial or open: B-12, C-03, C-05 (CLI swap in flight), C-06, D-04, D-05,
D-07 (accuracy arm), E-03 (two blocked cases), A-14 (production wiring), H-04.
The remaining work is mostly host integration, which is why it keeps colliding
with the other sessions. The verified work is on origin through `9ba8764`.

## The next 10, in dependency order

Each item names why it matters, the files, the proof, and what blocks it.

1. **C-05 CLI scoped approvals.** Replace the CLI's plain allow-always `Set` with
   `createScopedApprovals` (TTL grants, ledger, the CLI's stricter pattern).
   Files: `apps/cli/src/approve.ts`, `main.ts`, `tui/approval.ts`,
   `kernel-link.ts` plus tests. Proof: grants allow a same-pattern variant,
   expire after the TTL, never cover a chained command; the approval tests pass.
   Blocked on nothing right now; the T-30 subagent is in flight.
2. **C-03 constraint engine in the host PEP.** Compose
   `constraintPep(pep, [CORE_PACK, CODE_WORKSPACE_PACK])` in the CLI and server
   composition, and map real tool capability ids to pack annotations. Files:
   host composition (`apps/cli/src/*`, `apps/server/src/*`), core policy tests.
   Proof: an end-to-end dispatch test where an unannotated tool is denied.
   Blocked while the host entry files are another session's.
3. **D-04 lazy capability catalog.** Project the capability catalog by goal from
   the pack projection while the registry stays authoritative. Files:
   `packages/core/src/capabilities/` (catalog exists now), host wiring. Proof:
   unselected families cost no schema tokens. Depends on item 2.
4. **C-06 persist the verification ledger.** Have a host store
   `RunResult.verificationLedger` in the session journal and supply
   `getLedger`, so `ledger.get` stops returning not-implemented. Files:
   session host, `packages/core/src/protocols/session-handler.ts` caller,
   `packages/core/src/agent/*`. Proof: a session round-trip returns the ledger;
   a refusal case asserts no ledger for an unknown session. Depends on item 2's
   host composition.
5. **C-07 replay journal and ledger together.** Replay a recorded journal and
   ledger as one verification against a recorded-state fixture, and add a
   tamper fixture that must fail. Files: `scripts/replay.ts`, its test,
   `packages/core/src/verify/replay.ts`. Proof: tampered fixture exits 1,
   intact fixture exits 0. Independent, can start now.
6. **B-12 TUI thin client.** Move `use-run` and `use-effects` off the in-process
   `Agent` onto the protocol client, and land it as its own commit. Files:
   `apps/cli/src/tui/shell/*`, `tui/state/client.ts`. Proof: the TUI renders a
   first frame before the socket connects and holds no agent imports. Blocked
   while the TUI files are another session's.
7. **D-05 typed protected items and retention check.** Carry goal, plan,
   entities and claims as typed history items, pass them to
   `planCompaction`'s `retain`, and assert after every pass that the protected
   set is still present and that the plan is deterministic. Files:
   `packages/core/src/context/compaction.ts`, `agent/agent.ts`, tests. Proof:
   a compaction that would drop a protected item keeps it, and the same input
   yields the same retained set. Independent of the others.
8. **A-14 serialize real mutations.** Call `journal.mutation` from the actual
   mutation path (tool dispatch for write/edit, keyed by subject) and test two
   concurrent mutations to one entity producing ordered sequence numbers.
   Files: `packages/core/src/agent/agent.ts`, `events/journal.ts`, tests.
   Proof: the concurrency test runs against the production path, not just the
   journal API. Independent.
9. **D-07 accuracy arm.** Run the pre-registered protocol in
   `docs/ab-report.md` on a real model, five runs per task per arm, and record
   pass rate, spread, tokens and the kill-criteria verdict. Files:
   `docs/ab-report.md`, `evals/compare.ts`. Proof: a verdict beside each
   criterion. **Needs provider credentials**, which only the operator can
   supply.
10. **Terminal-restore guarantee (B-14).** Route the TUI SIGINT through the
    termination funnel, add crash handlers, and get a real PTY test for SIGTERM
    and Ctrl+D restoration. Files: `apps/cli/src/tui/shell/signals.ts`,
    `main.ts`, `verify-pty-exit.ts (removed)`. Proof: the PTY probe has no restore
    SKIP for the cases it can drive, and every graceful exit restores modes.
    Blocked while the TUI files are another session's.

## Parked until their blocker clears

- **H-04** stack facts corrections: waits for the TypeScript migration to settle.
- **E-03** two blocked ontology cases (free-text preservation, chat-history
  spans): wait for text-span and message-span APIs in the ontology package.
- **B-13** static wiring and budget decision record: waits for a quiet
  `decisions.tsv` window and an owner choice on the budgets.
