# 04 - Client framework roadmap

The client framework is the second half of the product. CLI/TUI ships first because it is
the cheapest place to see state corruption, but the contract is designed for every
surface from day one.

```
@morse/protocol
      |
@morse/client  --- contract | event store | reducer | transports | conformance
      |
      +-- CLI classic
      +-- Ink TUI
      +-- Web
      +-- Desktop (web + sidecar)
      +-- Mobile
      +-- IDE
      +-- Embed SDK surfaces
```

---

## C0 - Client contract and transports

**Current (`GAP`)**: `apps/cli/src/tui/state/client.ts` is a 14-line options/theme wrapper
used only by its test. There is no shared client package and no transport.

**100x target (`TARGET`)**: a new `@morse/client` package owning:

```ts
interface SessionEndpoint {
  request(req: SessionRequest): Promise<SessionResponse>;
  subscribe(fromSeq: number, onEvent: (e: SessionEvent) => void): Unsubscribe;
  readonly info: EndpointInfo;
}

interface ClientSurface {
  mount(endpoint: SessionEndpoint, options: ClientOptions): Promise<void>;
  render(state: ClientState): void;
  teardown(): Promise<void>;
}
```

Transports: `embed` (direct), `socket` (NDJSON over pipe/unix socket), `http-sse`,
`websocket`. The surface never knows which one it has.

**Acceptance**: a fake endpoint drives every surface in tests; no client file imports
`@morse/core`; transport selection is configuration.

**Depends**: P0 (`@morse/protocol`). **Blocks**: C1-C7.

---

## C1 - CLI/TUI as a thin client (first priority)

**Current (`GAP`)**: the TUI takes an `Agent` (`bootstrap.tsx:19-22`), calls
`agent.run` (`use-run.ts:39`), and reduces `AgentEvent` (`state/state.ts:173`).

**100x target (`TARGET`)**:

1. `createMorseClient(endpoint)` becomes the TUI entry point.
2. The reducer folds `SessionEvent` into view state; unknown events render a placeholder.
3. First frame paints before connect completes; connect is a background task with a
   visible status.
4. Reconnect resumes from the last rendered seq; the transcript window is bounded.
5. Input becomes session commands: submit, steer, cancel, approve, deny, attach, detach.
6. Type-ahead queues while a run is locked and submits FIFO on finish.
7. Approvals are keyed by request id and resolved through the protocol.
8. No tool dispatch, policy, history ownership, or compaction in the client.

**Acceptance**: the TUI passes the shared conformance suite as `tui`; a driven-frame test
starts with the socket unavailable, paints, connects, streams, reconnects, and resumes;
grep finds no `@morse/core` import in `apps/cli/src/tui` outside protocol types.

**Depends**: P1-P4, C0. **Blocks**: C3, C4.

---

## C2 - Classic CLI hardening

**Current (`GAP` partial)**: classic renderer, record/resume, and hot reload are real.
Missing: crash handler, SIGTERM/SIGHUP for classic, idle Ctrl+C quit, kernel-linked
headless and doctor. The exit-130 fix is in flight.

**100x target (`TARGET`)**:

- One `cleanup` registry: SIGINT, SIGTERM, SIGHUP, uncaughtException, unhandledRejection.
- Terminal restore is idempotent and tested against a real PTY.
- `--headless plain|json` and `--doctor` use the same endpoint as the TUI.
- Classic and TUI share the approval store and the session resume path.

**Acceptance**: a fake-TTY test sends each signal and asserts one cleanup; exit codes are
0/1/130 by contract; `--doctor` reports the attached kernel.

**Depends**: P1-P4.

---

## C3 - Conformance suite

**Current (`GAP`)**: `evals/surface-conformance.test.ts` runs against the fake surface;
`--surface` is not parsed; the real CLI imports neither the harness nor the protocol.

**100x target (`TARGET`)**: one suite, parameterized by a surface adapter:

```
conformance/
  host/       handshake, resume, sequence gaps, approvals, links, errors
  client/     first frame, replay, bounds, commands, approval UX, teardown
  surfaces/   cli, tui, web, desktop, mobile, ide, embed
```

Each surface declares capabilities; the suite skips only capabilities the surface
explicitly does not claim, never tests it silently fails.

**Acceptance**: `bun test conformance --surface tui` runs only the TUI adapter; the CLI
passes as `cli`; a deliberately broken surface fails with a readable diff.

**Depends**: C0, C1.

---

## C4 - Web client

**Current (`GAP`)**: no web app exists; the docs honestly call it a target design.

**100x target (`TARGET`)**:

- Browser app in `apps/web`, React + Vite, using `@morse/client` and `@morse/ui`.
- Transports: SSE for events, HTTP for commands, WebSocket for steer/approvals.
- Views: transcript, composer, approvals, session list, replay scrubber, settings.
- Auth: token entry, remembered connections, per-origin storage.
- Accessibility: keyboard-first, ARIA live regions for streaming, reduced motion.

**Acceptance**: the web surface passes conformance as `web`; it can attach to a local or
remote host; a 10k-event session scrolls at 60 fps with windowing.

**Depends**: C0, C3, P5 (server transport).

---

## C5 - Desktop client

**Current (`GAP`)**: no desktop app.

**100x target (`TARGET`)**:

- Electron shell embedding the web client plus a kernel sidecar.
- OS keychain for provider tokens; native menus; tray; auto-update.
- Offline-first: the sidecar is the local kernel; the web view is just a surface.

**Acceptance**: the desktop surface passes conformance as `desktop`; quitting drains the
sidecar; updating the shell refuses an incompatible protocol version.

**Depends**: C4, P4.

---

## C6 - Mobile, IDE, and future surfaces

**Current (`HORIZON`)**: nothing.

**100x target**:

- Mobile: a web-wrapper or React Native client focused on notifications, approvals, and
  steering, not full editing.
- IDE: a VS Code extension speaking the same protocol, with inline diffs and approvals.
- Bot surfaces: Slack/Discord/webhook clients built on the embed SDK.

**Acceptance**: each passes the conformance subset it claims; no surface forks the
protocol.

**Depends**: C3, C7.

---

## C7 - Embed SDK

**Current (`HORIZON`)**: no SDK package.

**100x target (`TARGET`)**: `@morse/sdk` exposes `createMorseAgent`, `openSession`,
`createEndpoint`, and host builders for embed/local/server. It is the supported way to
build a bot, a CI reviewer, or an IDE integration without touching kernel internals.

**Acceptance**: an example bot in `examples/embed-bot` runs offline with a scripted
provider; the SDK passes a typed surface test; no internal imports leak.

**Depends**: C0, A1.

---

## C8 - Rendering state and replay

**Current (`FOUNDATION` partial)**: `tui/state/state.ts` has a reducer and a 1000-item
settled cap; live items are unbounded.

**100x target (`TARGET`)**:

- A normalized event store keyed by item id, with derived selectors.
- Bounded live tail; per-item text windows; virtualized viewport.
- Replay mode: scrub by seq, jump to turn, filter by event type.
- State is serializable so a surface can resume from a snapshot plus deltas.

**Acceptance**: memory is flat over a 1M-event replay; scrubbing is O(log n); a snapshot
plus deltas equals a full replay (hash compare).

**Depends**: C0.

---

## C9 - Client budgets and performance

**Current (`GAP`)**: `scripts/check-perf-budgets.ts` needs a metrics file that does not
exist; it is not gated; the render-rate check is inverted.

**100x target (`TARGET`)**: metrics are produced by a harness for each surface, committed
as baselines, and checked in CI: first frame ms, render rate, idle/peak RSS, 200-turn
growth, replay time.

**Acceptance**: a regression fails CI with the metric name and delta; the baseline is
regenerated by one documented command.

**Depends**: C1, E2.

---

## C10 - Client transport security

**Current (`HORIZON`)**: server bearer auth exists; no client connects to it.

**100x target**: token storage per surface, TLS verification off loopback, origin checks,
no credentials in logs, session-scoped tokens, revocation.

**Acceptance**: a security test suite covers token leakage, origin confusion, and replay
of expired tokens.

**Depends**: P6.

---

## C11 - Theming, accessibility, and i18n

**Current (`FOUNDATION`)**: `@morse/ui` has theme tokens and glyphs.

**100x target**: a shared token set across surfaces, high-contrast and colorblind themes,
screen-reader labels, keyboard maps, and message catalogs.

**Acceptance**: snapshot tests per theme; keyboard-only traversal test; no hardcoded
English in shared components.
