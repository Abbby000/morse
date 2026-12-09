# Slice 2 conclusion and the next ten features

Slice 2 is concluded at the operator request on 2026-12-09.
The HTTP/SSE host slice was still running when this file was written.
Its result lands as its own follow-up commit.

## What Slice 2 shipped

Pushed to `origin/main` in four commits:

- `36cdce4` Add protocol, client, and SDK packages with the core kernel host.
- `bca607b` Serve the kernel host over a real local socket.
- `7c0d010` Point connect error imports at the protocol package.
- `9ab8a64` Add the shadow router module and fix the verify ontology import.

Packages under `packages/` now number nine packages in eight top-level folders.
They are `protocol`, `core`, `client`, `ui`, `sdk`, `connect`, `ontology`, and `adapters`.
The `adapters` folder holds `codex` and `local`.

Verified behaviour at conclusion:

- `@morse/protocol` owns the wire contract and imports `zod` only.
- Pure protocol files moved out of core and deleted there.
- One `MorseError` class lives in protocol and is re-exported by core.
- The kernel host embeds sessions in process and over a real loopback socket.
- SDK `embedHost` and `localHost` run against that host.
- Client transports cover embed, socket, HTTP/SSE, and WebSocket.
- `session.close` is a real protocol method with an idempotent handler case.
- Connect imports `MorseError` directly from the protocol package.
- UI themes cover high-contrast and colorblind sets through `resolveTheme`.

Known gaps carried into Slice 3 are listed below as features 1, 2, and 4.

## Next ten features

### 1. Finish the HTTP/SSE host transport

Why: `serverHost` still rejects with unsupported transport today.
Scope: core host http-sse factory seam, a server starter that mounts kernel dispatch and SSE replay, and SDK `serverHost` dialing it.
Acceptance: a real HTTP/SSE loopback test drives create, submit, events, and close through the SDK.

### 2. Per-session kernel close

Why: handler tracking closes sessions, but the kernel process still holds the session id.
Scope: a `closeSession` operation on `KernelProcess`, wired as the handler default seam in the kernel host builder.
Acceptance: kernel session ids no longer list a closed session, double close stays idempotent, and a later submit fails at the kernel.

### 3. Kernel daemon lifecycle

Why: a long-lived local kernel needs ownership, idle eviction, and crash recovery.
Scope: daemon entry point, lease handling, recovery replay from the journal, and endpoint discovery for thin clients.
Acceptance: a restarted daemon replays committed events and reattaches clients by sequence.

### 4. Real socket hosting at the named address

Why: the socket host today is loopback TCP with an ephemeral port.
Scope: named pipe on Windows and unix socket on POSIX behind the same local host starter.
Acceptance: the SDK local host runs over the named address on the current platform with the same session flow test.

### 5. Session links on the wire

Why: tap, borrow, and delegate exist as a registry only.
Scope: link methods in protocol, kernel links and presence runtime, and revocation events.
Acceptance: a parent session delegates to a child with a narrowed grant and receives its verified result.

### 6. Client replay buffer for late subscribers

Why: socket and WebSocket transports drop events that arrive before subscribe.
Scope: a bounded replay buffer in the client store attach path, shared by socket and WebSocket transports.
Acceptance: a subscriber that registers after `session.create` still receives the earliest events in order.

### 7. Typed session event union

Why: `SessionEvent.type` is still a bare string.
Scope: the event family union from the protocol design, with unknown types kept representable for old clients.
Acceptance: every family has a typed payload test and unknown events still render as placeholders.

### 8. TUI as a thin client

Why: the TUI still calls the in-process agent and folds `AgentEvent`.
Scope: move the TUI reducer onto `@morse/client`, feed it `SessionEvent`, and pass the UI theme set choice through `resolveTheme`.
Acceptance: the TUI passes the client conformance checks and survives the terminal closing mid-session.

### 9. Client conformance suite

Why: transports and surfaces need one shared proof instead of per-slice tests.
Scope: host and client suites inside `@morse/client` with surface adapters for CLI, TUI, and embed.
Acceptance: one command runs the suite per surface and a deliberately broken surface fails with a readable diff.

### 10. Web client surface

Why: the browser is the next reach multiplier after the conformance suite.
Scope: a browser app using `@morse/client` and `@morse/ui` over HTTP commands and SSE events.
Acceptance: the web surface attaches to a local or remote host and renders a long session with bounded memory.

## Ordering note

Features 1 and 2 close the two open Slice 2 gaps first.
Feature 3 makes the socket host durable.
Features 5 and 6 deepen protocol and client correctness.
Features 8 to 10 then widen reach on a proven contract.
