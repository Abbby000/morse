# 02 - Deployment topologies: embed, local, server/cloud, hybrid, mesh, desktop

The same kernel and the same client contract appear in every topology. Only the host,
transport, and trust boundary change.

```
                        +-------------------------------+
                        |        @morse/protocol        |
                        +-------------------------------+
                          ^               ^            ^
                          |               |            |
                   +------+----+   +------+----+  +----+------+
                   |  kernel   |   |  client   |  |  server   |
                   |  (@core)  |   | (@client) |  | (host)    |
                   +------+----+   +------+----+  +----+------+
                          |               |            |
        +-----------------+---------------+------------+-----------------+
        |                 |               |                              |
   embed host       local kernel      server/cloud                  mesh / desktop
   (in-process)     (socket/pipe)     (HTTP/SSE/WS)                 (links, sidecar)
```

## Topology A - Embed (in-process SDK)

`HORIZON` but starts now.

- Kernel runs inside the host application through `@morse/sdk`.
- No socket required. The endpoint is a direct function adapter.
- Tools are whatever the host registers (read-only in CI, full local in an IDE).
- Client surface is optional: a bot may render nothing and only consume the final result.
- Use cases: CI reviewer, Slack bot, IDE assistant, test harness, notebook.

Shape:

```ts
const morse = await createMorseAgent({
  provider: codexProvider({ model: "..." }),
  tools: [readTool, searchTool],
  policy: hostPolicy,
  storage: memoryStorage(),
});
const session = await morse.openSession({ cwd, grants });
for await (const event of session.events()) render(event);
await session.send("refactor src/foo.ts");
```

Trust boundary: the host process. Policy is still mandatory; the host supplies it.

## Topology B - Local kernel + thin client (the default CLI)

`GAP` today, the critical path.

- `morse` starts or attaches to a long-lived kernel daemon.
- Transport: NDJSON over a Unix socket (`$XDG_RUNTIME_DIR/morse/<kernel>.sock`), a Windows
  named pipe, or loopback TCP as a fallback.
- The CLI/TUI is a pure client. Closing the terminal leaves the session alive.
- Multiple clients can attach to one kernel; each subscribes from its own sequence.
- Idle kernels evict after a lease, or persist when sessions are open.
- `--embed` forces Topology A; `--connect` attaches to a remote host.

Durability: session journal on disk; replay by sequence; crash recovery reopens the last
committed event.

## Topology C - Server / cloud

`TARGET`.

- `morse serve` hosts many sessions for many tenants.
- Transports: HTTPS request/response, SSE for events, WebSocket for bidirectional streams.
- Auth: scoped bearer tokens (session:read, session:write, approval:decide, admin).
- Isolation: tenant -> workspace -> session; per-tenant policy packs and model allowlists.
- Storage: event log plus ledger per session; object storage for artifacts; Postgres/SQLite
  metadata.
- Horizontal scale: stateless HTTP edges, session-affine workers, shared event log.
- Clients: web, desktop, mobile, CI, SDK. Same protocol as local.

Trust boundary: the network. TLS required off loopback; origin checks; no ambient
credentials; per-session capability ceiling negotiated at handshake.

## Topology D - Hybrid split

`HORIZON`, with two directions:

1. **Local kernel, remote model.** The kernel and tools run on the user's machine; model
   calls go to a provider. This is today's default and stays the privacy-friendly path.
2. **Remote kernel, local tools.** A cloud kernel delegates tool execution to a local
   runner over an authenticated outbound channel. Useful when the model or the session
   must live centrally while file access stays local.

The second direction needs a **tool bridge**: a narrow, typed, auditable protocol where
the local runner executes only the capabilities the session grant allows, returns hashes
and receipts, and can be revoked instantly. It is not a shell tunnel. Each call is a
typed request with a capability check on both sides.

## Topology E - Mesh / federation

`HORIZON`, gated on session links and the kernel process.

- A session can **tap** another session's stream read-only, **borrow** its memory, or
  **delegate** work to it.
- Delegation creates a child session with a narrowed grant. The parent keeps the result
  and the ledger reference.
- Presence shows which hosts are reachable; revocation is immediate and recorded.
- This is how subagents become distributed without becoming a second product: the same
  link primitives, local or remote.

## Topology F - Desktop packaged

`TARGET` after the web client.

- A desktop shell (Electron for a single-language TS stack) embeds the web client and
  starts a kernel sidecar.
- OS keychain stores provider credentials; the sidecar owns local tools.
- Auto-update updates the shell and the sidecar together, with a protocol version check.
- Closing the window hides; quitting stops the sidecar after a drain.

## Topology matrix

| Property        | Embed          | Local kernel          | Server/cloud   | Hybrid    | Mesh           | Desktop         |
| --------------- | -------------- | --------------------- | -------------- | --------- | -------------- | --------------- |
| Kernel location | host process   | user machine          | datacenter     | split     | multiple       | sidecar         |
| Client          | host UI / none | CLI/TUI               | web/mobile/CI  | any       | any            | web in shell    |
| Transport       | direct call    | socket/pipe           | HTTPS/SSE/WS   | both      | socket + HTTPS | IPC + socket    |
| Auth            | host policy    | OS user + local token | scoped bearer  | both      | link grants    | OS keychain     |
| Durability      | caller-owned   | journal on disk       | replicated log | both      | per node       | journal on disk |
| Trust boundary  | process        | local user            | network        | two       | many           | OS user         |
| Offline         | yes            | yes                   | no             | tools yes | partial        | yes             |

## How the two frameworks embed without forking

1. **One protocol package.** `@morse/protocol` is the only shared dependency between
   kernel and client. No client imports `@morse/core`.
2. **One endpoint interface.** Hosts adapt their transport to `SessionEndpoint`. Clients
   adapt their surface to `ClientSurface`. The matrix is wiring, not code paths.
3. **Capability negotiation.** The handshake returns `protocolVersion`, `capabilities`,
   and `policyCeiling`. A surface renders what it supports and hides the rest.
4. **Graceful degradation.** A headless CI client ignores interactive approvals and
   auto-denies. A mobile client may not support diff rendering. Same protocol, different
   capability set.
5. **One conformance suite.** Every surface adapter runs the same suite; every host runs
   the same host suite. See `09-assurance-evals-and-slos.md`.

## Versioning and compatibility

- `protocolVersion` follows semver. Clients and hosts negotiate a minor range.
- Capabilities are additive flags, never inferred from version numbers.
- The event envelope is append-only: new event types are ignored by old clients, which
  must still render an unknown-event placeholder rather than crash.
- Session journals record the protocol version so replay can migrate.

## Concrete scale targets

`HORIZON` numbers, recorded so the architecture is sized for them:

- Local kernel: 100 concurrent sessions, 10k events/s sustained, baseline RSS under
  150 MB, 200-turn session growth under 32 MB.
- Server node: 500 active sessions, 50k events/s aggregated, p99 command latency 50 ms,
  replay of a 1M-event session under 2 s with windowing.
- Client: first frame under 16 ms, 60 fps under streaming, bounded memory regardless of
  session length.
- Protocol: resume from any sequence with zero gaps and at most one duplicate event.

These become gates in `09-assurance-evals-and-slos.md`, not aspirations in a README.
