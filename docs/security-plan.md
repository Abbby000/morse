# Security plan

Date 2026-12-06. This document is a plan. It ships no remote surface and changes no auth code.

It covers slice B-14 (REQ-010, REQ-022, REQ-072, REQ-078, REQ-098). Readers who need the current loopback server contract should read `docs/canonical/server-runtime.md`. Readers who need the wave gates should read `docs/archive/framework-foundation.md`, Path 3 and decision D-12.

## Scope and gate

No remote surface may be built until Wave 1 injection work and Wave 2 authentication and isolation have both passed. That is the conservative D-12 reading in `docs/archive/framework-foundation.md`. A plan row does not open the gate. A surface tranche starts only after the gate evidence is recorded green.

The existing headless server in `apps/server` is not changed by this plan. It binds to `127.0.0.1` by default today. Loopback-only operation is the current fact, not approval to expose the server on a network.

## 1. Terminal cleanup

### Guarantee

Every exit path that can still run code must do four things in order. It must abort in flight work so child processes and provider calls receive cancellation. It must exit the UI through its owner so terminal modes the UI owns are restored on unmount. It must remove the signal listeners it installed. It must report an interruption exit code where the host already defines one (130 for SIGINT and 143 for SIGTERM in the headless CLI path).

No guarantee is possible after SIGKILL, after a fatal native crash, or after power loss. Cleanup code does not run on those paths. The honest claim is narrower. Every graceful exit path restores terminal state and terminates child work. Ungraceful termination may leave the terminal in alternate screen or raw mode, and the user recovers with a terminal reset.

Update 2026-12-09: the classic REPL and the `--classic` flag were removed from the CLI. The REPL rows below and open decision 3 record the 2026-12-06 state and are obsolete.

### Current wiring by exit path

| Exit path                             | Wiring today                                                                                                                                                                                                                                                | Cleanup effect                                                                                               | Evidence today                                                                                                                                                                                                       | Gap                                                                                                                                                                                                                                          |
| ------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| SIGTERM, TUI                          | `apps/cli/src/tui/shell/signals.ts` funnels SIGTERM and SIGHUP into one callback. `apps/cli/src/tui/shell/shell-view.tsx` installs it and calls `terminateTui`, which aborts the active run and then calls Ink `exit`.                                      | Abort runs first. Ink unmount then restores the terminal state Ink owns, including leaving alternate screen. | `apps/cli/src/tui/shell/signals.test.ts` drives a fake signal host and checks the funnel, unsubscribe, and abort before exit order. The probe in section 1.2 measured process exit over pipes, not handler delivery. | On Windows, `kill(SIGTERM)` terminated a probe child without running its handler (measured in section 1.2). POSIX handler delivery was not measured in this slice.                                                                           |
| SIGHUP, TUI                           | Same funnel as SIGTERM in `signals.ts`.                                                                                                                                                                                                                     | Same abort then Ink exit path.                                                                               | Same fake host test as SIGTERM.                                                                                                                                                                                      | Not installable in the headless and REPL paths today. On Windows the probe observed `ENOSYS` from `kill(SIGHUP)` and the child kept running. Section 1.2 records this as SKIP.                                                               |
| Ctrl+C, TUI                           | `apps/cli/src/tui/shell/bootstrap.tsx` sets `exitOnCtrlC: false`. `apps/cli/src/tui/input/index.ts` treats the first Ctrl+C as an abort effect and a second Ctrl+C within one second as an exit effect. `useEffects` turns the exit effect into Ink `exit`. | First press cancels in flight work and keeps the terminal. Second press exits through Ink unmount.           | State logic read in `input/index.ts`. The probe did not send a real Ctrl+C keypress.                                                                                                                                 | Real PTY keypress delivery and timing are unmeasured in this slice. See the PTY gap below.                                                                                                                                                   |
| Ctrl+D, TUI                           | `input/index.ts` exits only when the composer is empty and no run is active. While editing, Ctrl+D deletes forward instead of exiting.                                                                                                                      | Empty composer exits through Ink unmount. Editing never triggers exit.                                       | State logic read in `input/index.ts`. The probe measured EOF over a pipe as an analogue only.                                                                                                                        | No real Ctrl+D keypress was measured. A pipe EOF is not a terminal keypress and must not be reported as one.                                                                                                                                 |
| SIGINT and SIGTERM, headless one shot | `apps/cli/src/main.ts` installs both handlers, aborts one controller, and sets exit code 130 or 143. A `finally` block removes both listeners, closes the recorder, and closes the session reader.                                                          | Abort reaches the agent run. Listener removal and resource close run on the way out.                         | Code read in `main.ts`.                                                                                                                                                                                              | SIGHUP has no handler on this path.                                                                                                                                                                                                          |
| SIGINT, classic REPL                  | `apps/cli/src/repl.ts` aborts on the first Ctrl+C. A second Ctrl+C within one second calls `process.exit(130)` directly. A `finally` block removes the listener on normal return.                                                                           | First press cancels the run. Second press ends the process at once.                                          | Code read in `repl.ts`.                                                                                                                                                                                              | Open decision. The direct `process.exit(130)` call bypasses the surrounding `finally` cleanup on that path. A code slice must either route the second press through the same cleanup funnel or record the fast exit as an accepted tradeoff. |
| Normal exit, TUI and REPL             | TUI exit effects call Ink `exit`. REPL `/exit` returns through the loop and the `finally` block.                                                                                                                                                            | Ink unmount restores terminal state. REPL listeners are removed.                                             | `apps/cli/src/tui/test-harness/verify-render-layer.ts` captures fake stream output and asserts both `\u001b[?1049h` and `\u001b[?1049l` after a normal driver stop.                                                  | That harness uses a fake stream, not a real PTY. It proves the leave alternate screen sequence is emitted on the normal stop path. It does not prove a real terminal driver restores modes.                                                  |

### Child processes

Aborting the run controller is the cancellation contract for tool and provider work. This plan claims only that contract. Process group kill for shell children belongs to the shell timeout and kill work in Path 2 of `docs/archive/framework-foundation.md` (A-10 and A-11). This plan does not assert that evidence. A future terminal cleanup claim must name the slice that proved child termination for the path it covers.

### How terminal cleanup is verified

Run the probe for behaviour that pipes can prove.

```
bun verify-pty-exit.ts (removed)
```

Measured on Windows on 2026-12-06. The probe spawns `bun -e` loop children over pipes. Default kill, `kill(SIGTERM)`, and `kill(SIGINT)` each terminated the child within the timeout. Piped stdin EOF ran the child cleanup marker and exited code 0. Parent stdio flags were unchanged before and after. The probe recorded SKIP for SIGHUP, because `kill(SIGHUP)` returned `ENOSYS` and the child kept running. The probe recorded SKIP for real PTY restoration, because pipe children have no terminal mode to restore. Exit code was 0 with 5 PASS, 0 FAIL, and 2 SKIP. Those SKIPs are the honest boundary of this probe.

Run the existing unit and harness checks for the wiring they cover.

```
bun test apps/cli/src/tui/shell
bun verify-interface.ts (removed)
```

`signals.test.ts` covers the signal funnel with a fake host. `verify-render-layer.ts` covers alternate screen enter and leave sequences in captured fake stream output on a normal stop. `verify-interface.ts (removed)` covers interface findings for REQ-098. It renders the real component into a fake TTY. It does not prove terminal restoration and must not be cited as that proof.

Not yet verified, and required before REQ-010 is claimed closed end to end:

- A real PTY test that sends SIGTERM and SIGHUP to a process attached to a terminal allocation, then asserts child exit, alternate screen leave, and raw mode off.
- A real PTY test that sends a Ctrl+D keypress to an empty composer and asserts the same restoration.
- A POSIX run of the signal paths, because Windows kill semantics measured here do not run signal handlers in the child.

No PTY allocation dependency exists in `package.json` today (checked 2026-12-06). Adding one is a dependency decision, not a probe detail. See open decisions.

### Rules for future terminal code

One cleanup funnel owns every graceful exit. Cleanup must be idempotent, because signal, keypress, and normal exit paths can converge. Listeners come off in a `finally` block or through the unsubscribe the funnel returns. Signal handlers abort work and request owner exit. They do not call `process.exit` before owned cleanup has run, except where an open decision explicitly accepts that tradeoff and records it.

## 2. Remote authentication plan

This section is a plan for later surfaces only. It approves nothing by itself. Every item below waits for the D-12 gate in the scope section.

### What exists today in `apps/server`

The headless server already has a loopback baseline. `apps/server/src/config.ts` defaults the bind to `127.0.0.1` on port 4123. It takes `MORSE_HOST`, `MORSE_PORT`, and `MORSE_API_TOKEN` from the environment. When no token is supplied, it generates one at startup for the operator. `apps/server/src/http.ts` compares bearer tokens with `timingSafeEqual`. `apps/server/src/router.ts` checks auth before every handler except `GET /health`. A failed check returns 401 with a fixed error body and a `WWW-Authenticate: Bearer` header. Session creation runs `cwd` through core `resolveInside`, then `realpath`, then `stat`, so a client selects only an existing directory inside the server root (`apps/server/src/sessions.ts`). Approval denies by default. Mutating commands reach a host callback that denies unless the caller supplied one.

That baseline is a starting point for the plan. It is not a remote design. One shared long lived token, loopback HTTP, and a single operator are not enough for a network surface.

### Authentication

- Authenticate at the boundary, before any handler, session lookup with side effects, or run dispatch. Internal code trusts the typed result of that check and does not recheck per route.
- Issue short lived per client tokens for any approved remote surface. Each token binds to one client identity and carries an expiry. Rotation and revocation must exist before a second client is admitted.
- Keep constant time comparison for secrets. Keep tokens out of URLs, logs, session files, and error bodies.
- Refuse a remote bind started without a token source. A generated token printed for a loopback operator is acceptable only while the bind stays on loopback.

### Authorization

- Separate controller and observer roles at the kernel policy ceiling, not by hiding buttons in a client. An observer may read events and session metadata. An observer must not start runs, approve commands, restore checkpoints, or delete sessions.
- Bind each token to the sessions its client created. Cross client session access denies even with a valid token for a different client.
- Enforce approval policy server side for every role. Allow always approvals stay scoped and expiring, per the D-19 reading in `docs/archive/framework-foundation.md`. No role gets implicit approval rights from authentication alone.
- Keep session `cwd` containment as an authorization boundary for remote creates, exactly as the loopback server does today.

### Sandboxing

- A remote surface must run with an explicit sandbox policy. `OPEN_POLICY` in `packages/core/src/sandbox/types.ts` allows every root, allows network, and sets no limits. It is forbidden for a remote surface.
- The policy must name allowed roots, deny network by default, and set command time and output byte limits. `packages/core/src/sandbox/policy.ts` already provides `checkPath`, `checkCommand`, `checkNetwork`, and `checkLimits` for hosts to enforce.
- Name the enforcing adapter in the tranche that ships. Per `packages/core/src/sandbox/README.md`, policy types alone are not a jail. No document may claim isolation from types without an adapter that enforces them.
- Keep all filesystem and process access behind the single runtime composition the server already uses (REQ-072). Remote surface code calls core through deps. It does not open files or spawn processes directly.
- Secrets never reach an unauthenticated caller, the model context, or logs. That invariant binds every tranche, remote or not.

### Transport

- TLS is required for any non loopback bind. Plain HTTP is acceptable only when the bind is loopback.
- Browser facing clients also need origin checks before credentialed requests are accepted. The exact origin policy belongs to the web tranche plan and stays an open decision below.
- There is no downgrade path. A client that cannot do TLS does not get a plaintext fallback on a remote bind.
- The public surface stays minimal. Health may stay unauthenticated and data free, as `GET /health` is today. Every other route requires auth (see section 3).

### Gate restated

Wave 1 must pass first. In foundation terms that means the invariant suite and fault injection evidence (A-13 and A-12) plus the injection and canary secret suites (E-03 and E-04) are green and recorded. Wave 2 must pass next. That means authentication and isolation evidence for a network reachable surface is green and recorded. Only then may a tranche such as S3 be planned into slices. F-01 owns the tranche plan. This document does not replace it.

## 3. Unauthenticated remote requests

An unauthenticated remote request must be refused. Refusal happens before the handler runs. No session is created, read, or listed. No run starts. No checkpoint is created, restored, or pruned. No approval is requested or granted. The response is 401 with `WWW-Authenticate: Bearer` and one fixed error body that does not reveal whether the token was missing, malformed, or wrong. The only permitted unauthenticated response is the data free health check, and only where the tranche plan names it.

The required test cases belong to the tranche that first ships a remote surface. They must not be written against a surface that does not exist yet.

- Missing `Authorization` header on a protected route returns 401 and changes no server state.
- Wrong token returns 401 and changes no server state.
- Malformed header (non Bearer scheme, empty token) returns 401 and changes no server state.
- A valid token for a different client returns refusal on another client session, proving authorization is checked beyond authentication.
- A valid token control case passes auth and reaches the handler, proving the refusal cases can actually observe a difference.
- An unauthenticated streaming subscribe attempt is refused before any event is sent.

Loopback coverage exists today and is the pattern to extend. `docs/canonical/server-runtime.md` records that the server tests and `scripts/smoke-server.ts` check anonymous rejection on the current host. REQ-022 names its evidence slot in `.agents/work/requirements.md`. When a remote surface is approved, its conformance suite must carry the six cases above against the real bind, including a non loopback or proxied arrangement if the tranche exposes one. Status code alone is not enough. Each refusal case also asserts unchanged state (no new session, no started run).

## 4. Open decisions

1. D-12 confirmation. `docs/archive/framework-foundation.md` records the conservative reading used here. `.agents/work/doc-issues.md` contains no D-12 row today (checked 2026-12-06), and followup notes still list D-12 for owner confirmation. Record the row or confirm the reading before any tranche planning cites this plan as gate evidence.
2. Real PTY driver. Choose how a real terminal allocation is created for the missing SIGTERM, SIGHUP, Ctrl+C, and Ctrl+D tests. No PTY dependency exists today. Adding one needs a dependency decision record.
3. REPL second Ctrl+C. Closed 2026-12-09 by removal: the classic REPL no longer exists in the CLI.
4. SIGHUP outside the TUI. Decide whether headless and REPL paths install SIGHUP handling or document it as unsupported. Today only the TUI installs it.
5. Remote token model. Decide issuance, expiry length, rotation, and revocation for per client tokens, and who operates them. The single `MORSE_API_TOKEN` shape does not carry to multi client use unchanged.
6. TLS termination point. Decide whether TLS ends at the server or at a proxy the host operates, and name the operator for certificates.
7. Browser origin policy. Decide allowed origins and credential rules for any web client tranche before that tranche is sliced.
8. Isolation level for the first remote tranche. Decide the minimum enforcement (explicit policy roots with a named local adapter, or a container backend) and the escape test evidence Wave 2 requires. Policy types alone do not satisfy this decision.
9. Observer enforcement point. Confirm in the F-01 tranche plan that observer limits live in kernel policy, and name the conformance cases that prove an observer approval is refused by the kernel.

## 5. Verification for this slice

```
bun verify-pty-exit.ts (removed)
bun verify-interface.ts (removed)
bun run docs:check
```

Expected results on Windows. The probe exits 0 and prints its PASS and SKIP lines without hiding either. `verify-interface.ts (removed)` reports its interface score. `bun run docs:check` proves generated docs are in sync and every documented `scripts/` path exists. Any `scripts/` path named in future edits to this document must exist before `docs:check` will pass.
