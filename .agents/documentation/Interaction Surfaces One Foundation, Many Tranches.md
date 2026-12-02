# Interaction Surfaces: One Foundation, Many Tranches

Companion to ARCHITECTURE.md, the risk register, and the performance document. Draft v0.1, December 2026.

## The idea

The agent is a **kernel** (the Semantic Layer, the Execution Layer, and the core of the Session Protocol) wrapped by **surfaces**. Every surface talks to the same kernel contract, but surfaces differ in how they connect, where code runs, whom they trust and how they are deployed.

We group surfaces into **tranches**. Surfaces inside a tranche share infrastructure with each other. Across tranches, only the kernel is shared. This matches how these environments really behave:

- The **rich client family** (web, desktop, mobile app, and similar) shares one interface and one UI model.
- The **terminal** has its own binding, because a terminal is a different kind of environment.
- **Hosted execution** (cloud, sandboxes, VMs) has its own protocol, because the problem there is provisioning, isolation and lifecycle, not rendering.

The rule that keeps this manageable: **surfaces contain no agent logic.** All judgment, policy, verification and state live in the kernel. A surface only connects, renders, asks and relays.

## The planes

Separate four connections that conventional agents tend to blur together.

| Plane | Connects | What is shared | What varies |
| --- | --- | --- | --- |
| **Session Protocol** | Surface to kernel: commands, events, approvals | The logical contract (turns, plans, actions, approvals, claims, resume) | The transport binding (in-process, stdio, Unix socket, WebSocket, HTTP with SSE) |
| **Execution Protocol** | Kernel to execution backend: filesystem, process, snapshot, network policy | The operation set | The backend (local host, container, microVM, VM, remote dev box) |
| **Provider Protocol** | Kernel to model providers | The normalized request and response shape | The provider adapter |
| **Tool protocols** | Kernel to external tools (MCP and similar) | The capability contract after lifting | The adapter per protocol |

Hosted deployments add a **control plane** for provisioning, session routing, authentication, quotas and billing. It sits beside the kernel and never inside it.

```
  SURFACES   TUI/CLI   SDK   Web   Desktop   Mobile   Editor   Agent-to-agent
                |       |     |       |        |        |            |
  SESSION   ----+-------+-----+-------+--------+--------+------------+----
  PROTOCOL        (one logical contract, several transport bindings)
                                   |
  KERNEL      Semantic Layer  +  Execution Layer  +  Policy gate  +  Ledger
                                   |
  EXECUTION   ---------------------+-------------------------------------
  PROTOCOL        (one operation set, several backends)
                |          |            |            |
  BACKENDS   Local host  Container   MicroVM/VM   Remote dev box
```

## The tranches

| Tranche | Surfaces | Session binding | Typical backend | What is unique |
| --- | --- | --- | --- | --- |
| **1. Terminal** | Interactive TUI, one-shot CLI, headless CI mode | In-process or stdio or Unix socket | Local host | Terminal restoration, pty handling, narrow widths, non-TTY mode |
| **2. Embedded** | SDK or library inside another application | Direct calls to the same protocol | Chosen by the host app | API stability, host-injected policy, no ownership of the process |
| **3. Rich clients** | Web, desktop, mobile app, editor integration | WebSocket or HTTP with SSE, one shared UI component model (editors use a protocol adapter) | Local or remote | Authentication, reconnection, notifications, rich diff review |
| **4. Hosted execution** | Cloud service, sandboxes, VMs | Session Protocol to a control plane, Execution Protocol to isolated workers | Container, microVM, VM | Provisioning, isolation, snapshots, quotas, egress control |
| **5. Integrations** | MCP server mode, agent-to-agent, REST API, CI actions | Protocol adapters | Any | Capability exposure, delegation, rate limits |

## The surface contract

Every surface, in every tranche, must do the following.

1. **Handshake** and declare a surface profile.
2. **Send commands and consume events** from the Session Protocol (submit, interrupt, approve, resume).
3. **Resume** from the last event sequence number after a disconnect.
4. **Render approvals** from the capability metadata and effect preview the server supplies, and return the user's decision. A surface never grants what policy denied.
5. **Respect its policy ceiling** (the most permissive mode the surface may ever request).
6. **Fail safe:** on crash or disconnect, the kernel keeps running or pauses safely, and any pending approval blocks only its own action.

A surface profile lets the kernel adapt its behavior to what the surface can actually do:

```yaml
surface: tui
protocolVersion: 1
interactive: true
render: { markdown: true, diff: true, images: false, color: auto }
input: { multiline: true, paste: true, fileMention: true }
approve: sync            # sync | async | none
policyCeiling: approve   # read-only | propose | approve | auto-edit | autonomous
```

A headless CI surface would declare `interactive: false`, `approve: none`, and a pre-approved scope. A mobile surface would declare `approve: async` so approvals can arrive by notification.

## Execution backends

The kernel never touches a machine directly. It calls an **execution backend** through one interface, and the policy gate sits in front of every call.

| Operation group | Examples |
| --- | --- |
| Filesystem | read, write (atomic), list, stat, watch |
| Process | spawn, stream output, kill the whole process group, enforce timeout and output cap |
| Environment | OS and toolchain facts, resource limits, scrubbed environment |
| Network | egress policy, allowlists |
| State | snapshot, restore, diff |
| Lifecycle | health, start, stop, destroy |

| Backend | Checkpoint mechanism | Isolation | Best for |
| --- | --- | --- | --- |
| **Local host** | Git worktree or branch, plus a snapshot directory | Process-level only, so rely on the policy gate | Interactive daily work |
| **Container** | Filesystem layer snapshots | Namespace-level, resource limits | Parallel and untrusted runs |
| **MicroVM or VM** | Whole-machine snapshots | Strongest | Multi-tenant cloud, untrusted code, long-lived dev environments |
| **Remote dev box** | Snapshot or git on the remote | Whatever the host provides | Working on a user's existing remote machine |

The invariants from the architecture (workspace confinement, checkpoint before write, atomic writes, bounded commands) must hold on **every** backend. A shared **backend conformance suite** proves it.

## Where the kernel runs

Kernel placement and backend placement are independent choices.

| Topology | Kernel | Backend | Use case |
| --- | --- | --- | --- |
| **A. All local** | User's machine | User's machine | TUI, desktop, embedded |
| **B. Local kernel, remote backend** | User's machine | Sandbox or VM | Safe execution with local control and keys |
| **C. All hosted** | Cloud | Cloud sandbox or VM | Background tasks, team use, mobile |
| **D. Hybrid** | Cloud | The user's own VM or dev box | Enterprise or existing infrastructure |

Because the Session Protocol and Execution Protocol are separate, moving between topologies is a configuration change, not a rewrite.

## Surface by surface

### Terminal: TUI, CLI and headless

The fastest interactive loop and the first surface to build. It binds in-process or over a local socket, and runs on the local host backend. It defaults to approve mode. A one-shot CLI and a headless CI mode reuse the same client with approvals pre-scoped or denied. Watch for terminal restoration on every exit path, tmux and SSH behavior, and non-TTY output. The minimum viable build is the thin TUI client from the architecture, with no agent logic inside it.

### Embedded SDK

The kernel as a library inside someone else's application, with the same protocol called directly. The host supplies the policy ceiling, the backend and the identity. Watch for API stability and for hosts that try to bypass the policy gate. Expose only high-level entry points (create session, submit turn, subscribe to events, respond to approvals) and keep internals private.

### Web

A browser client over WebSocket or HTTP with SSE, talking to a local or remote kernel. It is the richest place to review diffs, plans, claims and evidence, and to share a session read-only. Watch for authentication, origin checks, token handling, and reconnection. The minimum viable build is a read-write client plus an observer mode.

### Desktop

The web client packaged with a local kernel, adding operating-system integration: native file access, notifications, the system keychain for credentials, and tray or menu controls. It runs on topology A, or B when paired with a sandbox. Watch for update mechanisms and for keeping the kernel version in step with the client. It reuses the web UI, so the surface is thin.

### Mobile app

A thin remote client for monitoring and deciding, not for heavy editing. It connects to a hosted or home-network kernel and declares asynchronous approvals so push notifications can carry them. It should show plan progress, claims and evidence, diffs in a compact view, and one-tap approvals scoped narrowly. Watch for approval fatigue and for sending sensitive diffs to a lock screen.

### Editor integration

Uses an editor-facing protocol adapter on top of the Session Protocol. Its advantage is context the others lack: open files, selections, diagnostics, and the editor's own language server. Those become world-model facts with the trust label for user-provided context. Watch for double-handling of edits, so route edits through the kernel's policy gate and not directly through the editor.

### Cloud service

A multi-tenant control plane that authenticates users, provisions an isolated worker per session, routes the Session Protocol, enforces quotas, stores ledgers and checkpoints, and delivers results by notification, pull request, or both. It enables long-running background work and team sharing. Watch for tenant isolation, secrets handling, cost control, data residency, and abuse. Use the strictest policy ceiling here, and treat every tenant as untrusted.

### Sandboxes

Short-lived isolated environments (containers or microVM-style isolation) with default-deny networking, resource limits, a non-root user and a read-only base. Their special value is that the agent can run full test suites, install dependencies and execute untrusted code without risk to the user's machine. They also allow **parallel attempts**: run several approaches in separate sandboxes, verify each, and keep the best. Watch for startup time, so use warm pools and cached dependency layers.

### Virtual machines and long-lived dev environments

Persistent machines the agent works inside, with a small execution daemon that implements the Execution Protocol. They suit tasks that need system services, GUIs, full operating-system behavior, or state that must survive between sessions. Watch for configuration drift, snapshot size, and credential scope. Take a snapshot before risky steps and prefer rebuilding from a known image to repairing a drifted machine.

### Agent-to-agent and integrations

Exposes selected capabilities (verified edit, checkpoint, ontology query, run verification) as an MCP server or similar protocol, and accepts delegated tasks from orchestrators. Return results as claims with evidence, never as free text. Watch for capability over-exposure, and give delegated sessions a narrower policy than interactive ones.

## Being a good software and general engineer on every surface

Competence must not depend on which surface the user happens to use. That is achieved by putting engineering judgment in the kernel and letting the surface only change the environment.

### Environment awareness

Add an `Environment` entity to the ontology: operating system, toolchain versions, resources, network access, persistence, isolation level, and who is watching. The agent adapts accordingly:

- In a sandbox, it runs the full test suite freely and installs dependencies.
- On a user's laptop, it asks before heavy or slow commands.
- In a hosted background run, it works in small verified increments and delivers a branch or pull request as its output.
- With no one watching, it avoids anything that needs approval and reports what it could not do.

### One engineering workflow, everywhere

Encode the workflow as skills and policy, the same for every surface:

1. Understand the request and the code before changing anything.
2. Reproduce bugs first, with a failing test.
3. Make the smallest correct change.
4. Verify with tests, typecheck and lint, and read the real output.
5. Review its own diff before reporting.
6. Keep git hygiene: a branch per task, atomic commits, a drafted pull request description.
7. Report what changed, what was verified, what was not, and suggested follow-ups.

### General engineering beyond code

Domain packs (operations, data analysis, research, documentation) carry the same discipline: capabilities with preconditions and effects, claims with evidence, checkpoints before irreversible steps, and a ledger-derived report. A data task still ends with supported claims, not an assertion.

### Surface-specific strengths

| Surface | What it uniquely enables |
| --- | --- |
| Terminal | Quick interactive loops and scripting |
| Web and desktop | Rich diff, plan and evidence review; sharing |
| Mobile | Monitoring and fast approvals |
| Editor | Live context from open files and diagnostics |
| Sandboxes | Safe execution, parallel attempts, full test runs |
| Cloud | Long-running background work, team workflows |
| VMs | System-level tasks and persistent environments |

### Same competence, tested everywhere

Run the eval suite per backend. A task that passes on the local host must also pass in a sandbox and in a VM. Differences are bugs in the backend or the environment adaptation, not accepted variation.

## Cross-cutting rules

| Concern | Rule |
| --- | --- |
| **Identity and authentication** | Local surfaces rely on operating-system permissions on a Unix socket or loopback. Remote surfaces require TLS and short-lived tokens. Roles are controller and observer. |
| **Policy ceilings** | Each surface has a maximum mode. Hosted and mobile are the most restrictive. Autonomous mode is allowed only inside isolation. |
| **Session portability** | A session can start in the terminal and continue on the web by resuming from the ledger. A session can move between backends by exporting and importing a checkpoint. |
| **Observability** | One ledger format everywhere, with the surface and backend recorded on each event. |
| **Privacy and data handling** | Honor ignore rules on every surface. State clearly what leaves the machine. Hosted surfaces define retention and residency. |
| **Degraded modes** | If the network drops, the kernel pauses safely. If a backend is unhealthy, new actions are refused with a clear error. |
| **Cost and quotas** | Budgets travel with the session. Hosted surfaces add per-tenant quotas. |
| **Versioning** | The handshake negotiates protocol, kernel and ontology versions, and refuses incompatible combinations with a clear message. |

## Conformance and testing

- **Surface conformance suite:** the same scripted scenarios (simple turn, multi-tool turn, approval, denial, interrupt, disconnect and resume) run against every surface.
- **Backend conformance suite:** every invariant (confinement, checkpoint before write, atomic writes, timeouts, process-group kill) verified on every backend.
- **Fake surface harness:** a scripted client that drives the kernel with no real UI, so the agent is testable without any front end.
- **Golden protocol transcripts:** recorded message sequences that must stay compatible across versions.
- **Matrix runs:** surface by backend combinations nightly, with the scripted provider for determinism.
- **Security tests per tranche:** authentication, origin checks, isolation escape attempts, and tenant separation.

## Build order

| Phase | Deliverable | Exit criteria |
| --- | --- | --- |
| S0 | Extract the Session Protocol and Execution Protocol as explicit interfaces; add the fake surface harness | The existing TUI runs through the protocol with no behavior change |
| S1 | Terminal tranche: TUI, one-shot CLI, headless CI | Conformance suite green; terminal always restored |
| S2 | Embedded SDK | A sample host app runs a session using only public entry points |
| S3 | Local server and web client with observer mode | Resume and reconnect tests pass |
| S4 | Container sandbox backend and the Execution Protocol worker | Backend conformance suite green; escape-attempt suite passes |
| S5 | Desktop wrapper | Uses the web client; keychain and notifications work |
| S6 | Cloud control plane | Tenant isolation tests pass; quotas enforced; strict policy ceiling |
| S7 | Mobile client and editor integration | Async approvals work; editor edits route through the policy gate |
| S8 | VM backends and long-lived environments | Snapshot, restore and drift handling proven |

This ordering follows the risk register: Wave 1 safety work finishes before any remote surface exists, and remote work (S3 onward) needs the Wave 2 items on authentication, isolation, cost and approvals.

## Mapping to this repository

The repository already separates `apps/` from `packages/`. A natural split, to confirm after the mapping audit:

- `packages/`: kernel, semantic layer, protocol definitions, backend implementations (local, container, remote), the SDK, and compatibility adapters.
- `apps/`: one folder per surface (terminal, web, desktop, and so on), each containing presentation code only.
- A lint and dependency-boundary rule: anything under `apps/` may import protocol types and the SDK, but never kernel internals or runtime code.

Fill in the real package names once the audit output is available.

## Open decisions

- Primary remote transport: WebSocket or HTTP with SSE.
- Whether the Execution Protocol worker is written once in the main language or is a separate small daemon.
- Which sandbox technology to build on first, and how to keep startup fast.
- Whether the terminal and web clients share a rendering model or stay separate.
- How session export and import represents checkpoints across different backends.
- Which surfaces, if any, are allowed to run in autonomous mode, and under what isolation guarantees.
