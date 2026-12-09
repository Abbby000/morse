# 01 - Architecture layers, data model, and package boundaries

## The layered picture

```
L5  Assurance      conformance matrix | evals | perf budgets | replay | security gates
L4  Clients        CLI classic | Ink TUI | Web | Desktop | Mobile | IDE | Embed SDK
L3  Hosts          embed host | local kernel daemon | server host | desktop sidecar | mesh node
L2  Session fabric session protocol | event stream | execution protocol | links | grants | transports
L1  Kernel         agent loop | policy PEP | tools | context | memory | ledger | approvals | routing
L0  Primitives     @morse/protocol | ports | errors | capabilities | ontology ids | schemas
```

Two frameworks live across these layers:

- **Agent framework** = L0-L2 kernel side (plus the adapters it composes).
- **Client framework** = L0 protocol plus L4 surfaces (plus the transports in L2).

They meet only at the **session protocol**. That seam is what makes every deployment
topology in `02-deployment-topologies.md` a configuration choice instead of a rewrite.

## Core data model

```
Kernel
  id, version, capabilities, sessions: Map<SessionId, Session>

Session
  id, rootId, parentId?, title, cwd, status (active | idle | closed | crashed)
  modelConfig, grants: Grant[], createdAt, lastSeq, metadata

Turn
  id, sessionId, index, status, usage, startedAt, endedAt

Event
  seq            monotonic per session, gap-free
  sessionId, turnId?, itemId?, causationId?
  ts, type, payload

Item (event payload union)
  message | tool_call | tool_result | approval | claim | evidence
  checkpoint | link | steer | compaction | error | usage

Approval
  id, request, decision, scope (once | pattern | session | time-boxed)
  pattern?, expiresAt?, decidedBy, ledgerRef?

Claim
  id, text, status (open | supported | refuted | stale | unsupported)
  provenance, turnId, evidence: EvidenceId[]

Evidence
  id, kind (tool_result | file | test | replay | human), ref, hash, trust

Link
  id, fromSession, toSession, mode (tap | borrow | delegate)
  grants, presence, createdAt, revokedAt?

Grant
  capability, scope, expiresAt?, source (user | policy | parent | link)

Checkpoint
  id, kind (mutation | session), entityRef, before, after, turnId
```

The event envelope is the spine. Every feature is expressible as events plus commands;
no client needs a private side channel.

## Interfaces that make embedding neat

```ts
// The only thing a client knows about a host.
interface SessionEndpoint {
  request(req: SessionRequest): Promise<SessionResponse>;
  subscribe(fromSeq: number, onEvent: (e: SessionEvent) => void): Unsubscribe;
  readonly info: EndpointInfo; // protocolVersion, capabilities, transport
}

// A client surface is a renderer plus an input adapter.
interface ClientSurface {
  mount(endpoint: SessionEndpoint, options: ClientOptions): Promise<void>;
  render(state: ClientState): void;
  teardown(): Promise<void>;
}

// A host owns a kernel and exposes endpoints.
interface KernelHost {
  start(): Promise<EndpointInfo>;
  endpointFor(transport: TransportKind): SessionEndpoint;
  stop(): Promise<void>;
}
```

Embedding is then: pick a host (`EmbedHost`, `LocalKernelHost`, `ServerHost`,
`SidecarHost`), pick a transport, pick a surface. No forks.

## Package ownership (target)

| Package                 | Owns                                                                                                          | May import                                                    |
| ----------------------- | ------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------- |
| `@morse/protocol`       | Event envelope, session/execution method schemas, links, handshake, protocol errors. Pure types + validation. | zod only                                                      |
| `@morse/core`           | Kernel: agent loop, policy, tools, context, memory, ledger, approvals, routing, ports.                        | `@morse/protocol`, ports, adapters never                      |
| `@morse/client`         | Client contract, normalized event store, reducer, transports (socket/SSE/WS/embed), conformance harness.      | `@morse/protocol` only                                        |
| `@morse/ui`             | Pure rendering helpers: theme tokens, markdown, layout, tool presentation data.                               | nothing app-specific                                          |
| `@morse/sdk`            | Embed API: `createMorseAgent`, `openSession`, host builders, typed client.                                    | `@morse/core`, `@morse/protocol`, `@morse/client`             |
| `@morse/connect`        | Remote providers, saved connections, credential refs, store.                                                  | `@morse/core`, `@morse/protocol`                              |
| `@morse/adapters-codex` | Codex auth, catalog, wire format, SSE folding.                                                                | `@morse/core`, `@morse/protocol`                              |
| `@morse/adapters-local` | Filesystem, shell runner, platform, file session store.                                                       | `@morse/core`, `@morse/protocol`                              |
| `@morse/cli`            | Classic CLI, Ink TUI, headless, doctor, launcher.                                                             | `@morse/client`, `@morse/protocol`, `@morse/ui`, `@morse/sdk` |
| `@morse/web`            | Browser client.                                                                                               | `@morse/client`, `@morse/protocol`, `@morse/ui`               |
| `@morse/desktop`        | Desktop shell + kernel sidecar.                                                                               | `@morse/client`, `@morse/sdk`                                 |
| `@morse/server`         | HTTP/WS host, sessions, auth, checkpoints, tenancy.                                                           | `@morse/core`, `@morse/protocol`, adapters                    |

Hard rules carried forward from `architecture.json`:

- `@morse/core` never imports a client, UI, app, or adapter.
- `@morse/client` never imports `@morse/core`. That is the thin-client invariant as a
  package boundary instead of a code review.
- Only hosts compose kernels with adapters.

## Migration shape for the protocol split

`GAP` today the protocol lives in `packages/core/src/protocols`. `TARGET`:

1. Create `packages/protocol` with the existing schemas moved, and re-export them from
   `packages/core/src/protocols/index.ts`.
2. Migrate `@morse/core`, `@morse/connect`, `@morse/server`, `@morse/cli` to import from
   `@morse/protocol`.
3. Delete the core protocol files and the re-export shim in the same wave. No permanent
   compatibility layer.

This follows the repo's own migration principle and keeps the client package clean.

## Module README requirement

Every new folder gets a README before code, per `AGENTS.md`. The workstream template in
`06-workstreams-and-delegation.md` includes it as a deliverable.

## What stays small on purpose

- `@morse/ui` stays pure. No protocol, no state machine.
- `@morse/client` is a reducer plus transports, not a second agent.
- Surfaces own layout and input, nothing else.
- The kernel has no knowledge of which client is attached.

That is the whole trick: the middle stays small, the edges multiply.
