# 10 - Risks, kill criteria, and non-goals

The ambition is intentionally unconstrained. This file is where it stays honest.

## Technical risks

| Risk                       | Where it bites                               | Mitigation                                                                                        |
| -------------------------- | -------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| Protocol churn             | every client and host                        | version negotiation, capability flags, append-only event union, conformance suite before surfaces |
| Event ordering bugs        | replay, resume, approvals                    | single writer per session, gap detection, snapshot+delta hash test                                |
| Kernel lifecycle races     | attach/detach, idle eviction, crash recovery | lease refcounts, lock file, kill -9 recovery fixture                                              |
| Multi-tenant leakage       | server/cloud                                 | tenant-scoped storage keys, per-request auth context, isolation tests                             |
| Local tool bridge abuse    | hybrid topology                              | typed requests, capability check on both sides, receipts, instant revocation                      |
| Socket security on Windows | local kernel                                 | named pipe ACLs, per-user token, no world-writable path                                           |
| Unbounded memory           | long sessions, clients                       | event-store windowing, compaction with checkpoints, growth budgets                                |
| Provider limits/outages    | routing, evals                               | fallback chains, retry budgets, scripted provider for tests                                       |
| Subagent runaway           | cost, fan-out                                | depth/fan-out ceilings, parent cancellation, grant intersection                                   |
| Ontology overreach         | prompt cost, correctness                     | A/B experiment, pre-registered kill criteria                                                      |
| Surface parity debt        | web/desktop/mobile                           | conformance-as-contract, declare capabilities instead of pretending                               |
| Gate drift                 | assurance                                    | one owner of gate lists, CI required checks, evidence policy                                      |

## Process risks

- **Concurrent agents on one tree.** The investigation already saw HEAD move and 23 dirty
  paths. Mitigation: one owner per file, shared manifests serialized, "in flight" labels,
  no drive-by edits.
- **"Done" inflation.** Docs have repeatedly claimed features the code lacked (kernel,
  socket, B-12, budgets). Mitigation: evidence policy, adversarial reviewers, gap-report
  updates per wave.
- **Scope explosion.** 100x invites everything at once. Mitigation: waves, one critical
  path, kill criteria below.
- **Test weakening under pressure.** Mitigation: test-integrity gate, review checklist,
  never raise a baseline.

## Kill criteria

Stop or shrink an ambition when:

1. A `HORIZON` item has no module, no gate, and no user after two waves. Cut it.
2. The ontology A/B shows no measurable benefit at real cost. Keep the safe subset
   (sanitizer, projection, trust labels) and drop the expensive rest.
3. Session links cannot prove revocation in under one second. Do not ship delegation.
4. The web client cannot pass conformance without forking the protocol. Fix the protocol
   or drop the surface; never fork.
5. Multi-tenant isolation has one unresolved leak. Cloud stays single-tenant.
6. A perf target needs a design that breaks replay. Replay wins.
7. A surface's maintenance cost exceeds its users for two releases. Retire it.

## Non-goals

- Training or serving models.
- A general-purpose RPA or browser-automation product.
- A full IDE. The IDE integration is a client, not a replacement.
- A hosted SaaS in this repo. The server is a reference host.
- Cross-user collaboration on one session beyond links and presence.
- Bit-for-bit UI parity across surfaces. Capability parity, not pixel parity.
- A plugin marketplace. Adapters are packages with conformance fixtures.

## The "delusional but buildable" test

Every ambition must pass this test before it enters a wave:

1. **A module.** Which package and file owns it?
2. **A contract.** Which protocol method or interface exposes it?
3. **A gate.** Which test or metric proves it?
4. **A user.** Which topology or surface needs it?
5. **A slice.** Can one subagent ship a useful piece in one wave?

If any answer is missing, the item stays in `HORIZON`, not in a schedule.

## Deliberately unconstrained bets

These are the bets that make the framework 100x rather than 10% better. They are allowed
to feel too large:

- The kernel as a durable, multi-session host rather than a function call.
- Clients as disposable surfaces over one protocol, including web and desktop.
- Subagents as linked sessions, not special-cased recursion.
- Memory as a typed, trust-labeled world model rather than a bigger prompt.
- Completion gated by a claim-evidence ledger rather than the model's word.
- Embed, local, server, hybrid, and mesh as configurations of one design.
- One conformance suite that any surface can run.

## How we will know it worked

- A session started in the terminal is resumed in a browser without a fork.
- A subagent runs on another host with a narrower grant and its claims are auditable.
- A replay reconstructs a run and explains every policy decision.
- A surface is added without touching the kernel.
- A gate fails when the framework regresses, not after a user reports it.
- The docs' status lines match the code because the evidence policy makes lying expensive.
