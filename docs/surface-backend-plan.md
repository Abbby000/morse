# Surface and backend plan for tranches S3 to S8

**Status.** Planning only. Nothing in this document is approved to build.

No tranche below may start until its wave gate has passed and the pass is recorded.
A row in this plan does not open a gate.
A future slice spec must turn candidate slices into one intent with a failing test first.
Out of scope for this plan are tranches S0 to S2.
They are upstream work, including the thin client exit and the fake surface harness.

Sources for this plan follow.

- `.agents/work/slices/F-01.md` owns this slice.
- `docs/framework-foundation.md` Path 6 and decision D-12 own the gate rule.
- `.agents/documentation/Interaction Surfaces One Foundation, Many Tranches.md` owns tranche goals, build order, and exit criteria at lines 230 to 237.
- The risk register in `.agents/documentation/` owns the Wave 1 and Wave 2 risk lists at lines 257 to 259.
- `docs/adr/0001-session-protocol.md` owns the protocol framing facts.
- `.agents/work/requirements.md` owns REQ-054 to REQ-059 for these tranches.

REQ-047 and REQ-049 also attach to F-01 in the foundation path.
They name roadmap phases outside these tranches and add no tranche here.

## Gate names used in every tranche

**D-12.** No remote surface exists until Wave 1 and Wave 2 have both passed.
Remote work starts at S3, so D-12 applies to every tranche in this plan.

**Wave 1.** Injection and safety work passes first.
The register lists R3 hidden bypass paths, R4 destructive or out-of-scope actions, R5 prompt injection through data, R7 secrets exposure, R10 silent wrong code and false completion, R14 race conditions, and R24 regressions from contributors and coding agents.
The register adds the R1 and R2 process rules.
In foundation terms this wave includes the A-13 invariant suite, A-12 fault injection, A-07 rollback, the five run eval smoke set, and the Path 5 injection suite and canary secret work.

**Wave 2.** Authentication and isolation work passes before wider release or any remote or hosted surface.
The register lists R6 untrusted plugins, tools, packs, and dependencies, R8 sandbox escape, R9 unauthorized access to a remote server, R11 world model drift, R13 compaction loss, R15 flaky or gamed evals, R16 token and latency overhead, R17 cost runaway, R20 model or provider changes, R21 multi-surface complexity, and R26 approval fatigue.
The surfaces document gives the short form as authentication, isolation, cost, and approvals.

Two upstream exits matter in addition to D-12.

- B-12 makes the existing TUI a thin client over the protocol.
- B-14 records a written remote authentication plan.
  The plan is not a remote surface.

## Protocol baseline every tranche must keep

The Session Protocol envelope does not depend on the transport.
ADR-0001 fixes JSON-RPC 2.0 objects as the outer envelope, carried as newline-delimited JSON over a local socket.
A client sends a handshake before any command.
The handshake result carries the application protocol version.
The surface profile declares `protocolVersion`, approve mode, and `policyCeiling`.
A version mismatch closes the connection with a structured error.
Payload validation happens at the boundary only.

Surfaces hold no agent logic.
A surface connects, renders, asks, and relays.
The kernel keeps policy, verification, and state.
A surface never grants what policy denied.
It respects its policy ceiling.
It resumes from the last event sequence number after a disconnect.

## Conformance baseline every tranche must pass

**Session Protocol fake-surface conformance.** The same scripted scenarios run against every surface.
The scenarios cover a simple turn, a multi-tool turn, approval, denial, interrupt, disconnect, and resume.
The fake harness speaks only the public protocol and holds no kernel.

**Golden transcripts.** Recorded message sequences in `evals/fixtures/` pin the envelope.
A field rename fails a golden test.
A wire change needs an intended fixture update and a recorded reason.

**Backend conformance suite.** A tranche that adds or changes a backend must prove confinement, checkpoint before write, atomic writes, timeouts, and process-group kill on that backend.
A task that passes on the local host must also pass on the new backend.
A difference is a backend bug or an environment adaptation bug.
It is not accepted variation.

**Security tests per tranche.** Authentication, origin checks, isolation escape attempts, and tenant separation run where the tranche exposes that risk.

## S3. Local server and web client with observer mode

**Goal.** A local server and a web client speak the Session Protocol to a local or remote kernel.
The web client offers a controller role and a read-only observer role.
The surfaces document exit for S3 is passing resume and reconnect tests.
REQ-054 owns this tranche.

**Candidate slices.**

- Record the primary remote transport choice, WebSocket or HTTP with SSE.
- Bind a local server to the Session Protocol with handshake, version refusal, and resume from a sequence number.
- Build the web client controller role over that binding.
- Enforce observer mode as a policy ceiling in the kernel.
  The kernel refuses observer approvals.
  A hidden button in the UI is not enforcement.
- Add authentication, origin checks, and short-lived token handling for any binding beyond loopback.
  Local bindings rely on operating system permissions.
  Remote bindings need transport security.

**Wave gate first.** D-12 gates S3 first because S3 is the first remote-capable tranche.
Wave 1 injection work must pass, including R5 prompt injection and R7 secrets exposure.
Wave 2 authentication and isolation work must pass, including R9 unauthorized remote access, R21 multi-surface complexity, and R26 approval fatigue.
B-12 and the B-14 written remote authentication plan must also be recorded.

**Conformance suite.** S3 must pass Session Protocol fake-surface conformance with a web profile.
The suite needs resume and reconnect cases and an observer-cannot-approve case.
S3 must pass the golden transcripts unchanged, or record an intended wire change.
REQ-054 names `evals/surface-conformance.test.ts` with the web surface as the planned test entry.

## S4. Container sandbox backend and Execution Protocol worker

**Goal.** A container backend runs code in isolation through the Execution Protocol.
A worker speaks the Execution Protocol to the kernel.
The surfaces document exit for S4 is a green backend conformance suite and a passing escape-attempt suite.
REQ-055 owns this tranche.

**Candidate slices.**

- Record the worker shape choice.
  The choice is one worker in the main language or a separate small daemon.
- Implement container operations for filesystem, process, environment, network, state, and lifecycle.
- Set default-deny networking, resource limits, a non-root user, and a read-only base.
- Plan warm pools and cached dependency layers so startup stays fast.

**Wave gate first.** D-12 gates S4 as remote work in planned order after S3.
Wave 1 must pass with the A-13 invariants holding on the container backend.
Wave 2 must pass for R8 sandbox escape, R6 untrusted code, and R17 resource cost.

**Conformance suite.** S4 must pass the backend conformance suite on the container backend with no accepted variation from the local backend.
S4 must pass the escape-attempt suite.
S4 must keep Session Protocol fake-surface conformance green and must pass the golden transcripts.
REQ-055 names `evals/backend-conformance.test.ts` with the container backend as a planned test entry.
That file does not exist yet.
A future slice creates it under an approved spec.

## S5. Desktop wrapper

**Goal.** The S3 web client ships packaged with a local kernel.
The desktop wrapper adds operating system notifications, system keychain credential storage, and tray or menu controls.
It reuses the web UI.
It adds no agent logic and no separate remote path.
The surfaces document exit for S5 is a working keychain and working notifications over the web client.
REQ-056 owns this tranche.

**Candidate slices.**

- Package the web client with a local kernel at matching versions.
- Store credentials through the operating system keychain.
- Deliver approval and completion notifications from the kernel surface session.
- Plan the update mechanism so kernel and client versions stay in step.

**Wave gate first.** D-12 binds S5 through S3.
Wave 1 injection work and Wave 2 authentication and isolation work must already have passed for S3.
S5 also needs the S3 exit recorded green first.
If S3 is blocked, S5 is blocked.

**Conformance suite.** S5 must pass Session Protocol fake-surface conformance with a desktop profile.
The suite needs keychain and notification cases and a version parity handshake case.
S5 must pass the golden transcripts.
REQ-056 names `evals/surface-conformance.test.ts` with the desktop surface as the planned test entry.

## S6. Cloud control plane

**Goal.** A multi-tenant control plane sits beside the kernel and never inside it.
The plane authenticates users.
It provisions one isolated worker per session.
It routes the Session Protocol.
It enforces quotas and stores ledgers and checkpoints.
Every tenant is untrusted.
The plane uses the strictest policy ceiling.
The surfaces document exit for S6 is passing tenant isolation tests, enforced quotas, and the strict policy ceiling.
REQ-057 owns this tranche.

**Candidate slices.**

- Build tenant authentication and session routing in the control plane.
- Provision one isolated worker per session and bind its lifecycle to quota checks.
- Store ledgers and checkpoints per tenant with separation between tenants.
- Enforce per-tenant quotas and cost limits before work starts.
- Record data residency, retention, secrets handling, and abuse handling.

**Wave gate first.** D-12 gates S6 in full.
Wave 1 injection work must pass.
Wave 2 authentication and isolation work must pass for R9 auth, R8 tenant isolation and escape, R17 quota and cost runaway, and R26 approvals.
S6 also needs the S4 backend conformance exit green first because the plane provisions those workers.

**Conformance suite.** S6 must pass the backend conformance suite for the cloud backend.
S6 must pass tenant separation, quota enforcement, and strict ceiling security tests.
S6 must pass Session Protocol fake-surface conformance through control plane routing.
S6 must pass the golden transcripts.
REQ-057 names `evals/backend-conformance.test.ts` with the cloud backend as a planned test entry.
That file does not exist yet.

## S7. Mobile client and editor integration

**Goal.** A thin mobile client monitors work and carries decisions.
It declares async approvals so push notifications can carry them.
An editor adapter puts open files, selection, and diagnostics into the world model as user-provided context with a trust label.
Editor edits route through the policy gate.
They never write directly through the editor.
The surfaces document exit for S7 is working async approvals and editor edits through the policy gate.
REQ-058 owns this tranche.

**Candidate slices.**

- Build the mobile client for plan progress, claims and evidence, compact diffs, and narrow one-tap approvals.
- Bind mobile approvals to expiring scoped decisions.
- Keep sensitive diffs off lock screens.
- Build the editor adapter over the Session Protocol.
- Label editor context as tool data or external data so it cannot act as instructions.

**Wave gate first.** D-12 gates S7.
Wave 1 injection work must pass for R5 prompt injection through editor and open-file context.
Trust labels and provenance from Path 5 must exist before editor context feeds the model.
Wave 2 authentication and isolation work must pass for R9 tokens, R26 approval fatigue, and R21 multi-surface complexity.
S7 also needs a reachable kernel from S3 on a home network or from S6 in hosted use.

**Conformance suite.** S7 must pass Session Protocol fake-surface conformance for the mobile and editor profiles.
The suite needs async approval cases and an editor-edit-through-policy-gate case.
S7 must pass the golden transcripts.
REQ-058 names `evals/surface-conformance.test.ts` with the mobile and editor surfaces as the planned test entry.

## S8. VM backends and long-lived environments

**Goal.** A VM or microVM backend runs a persistent machine through an Execution Protocol daemon.
The machine suits tasks that need system services, a GUI, full operating system behavior, or state that survives between sessions.
The agent snapshots before risky steps.
It prefers a rebuild from a known image over repair of a drifted machine.
The surfaces document exit for S8 is proven snapshot, restore, and drift handling.
REQ-059 owns this tranche.

**Candidate slices.**

- Implement the VM backend operations for filesystem, process, environment, network, state, and lifecycle.
- Add snapshot and restore over the Execution Protocol with size limits recorded.
- Detect configuration drift and rebuild from a known image when drift passes a recorded bound.
- Scope credentials to the machine and to the session lifetime.

**Wave gate first.** D-12 gates S8.
Wave 1 injection work must pass.
Wave 2 authentication and isolation work must pass for R8 strongest isolation, R11 world model drift, R7 credential scope, and R17 cost.
S8 also needs the S4 backend conformance pattern proven on containers first.

**Conformance suite.** S8 must pass the backend conformance suite on the VM backend.
The suite needs snapshot and restore cases and configuration drift cases.
S8 must keep Session Protocol fake-surface conformance green.
S8 must pass the golden transcripts.
REQ-059 names `evals/backend-conformance.test.ts` with the VM backend as a planned test entry.
That file does not exist yet.

## Open decisions carried forward

These decisions stay open.
This plan does not settle them.

- Primary remote transport, WebSocket or HTTP with SSE.
- Worker language and daemon shape for the Execution Protocol.
- First sandbox technology and startup cost.
- Shared or separate rendering model for terminal and web clients.
- Checkpoint export and import across different backends.
- Which surfaces may run in autonomous mode, and under what isolation guarantees.

## Approval rule

A tranche starts only when three facts are recorded.

1. Its wave gate has passed, Wave 1 and Wave 2 for D-12.
2. Its conformance suite exists or its slice spec names the failing test that creates it.
3. Its candidate slices have become approved slice specs.

Until then S3 to S8 stay planned entries in `.agents/work/followups.md`.
The plan builds nothing.
