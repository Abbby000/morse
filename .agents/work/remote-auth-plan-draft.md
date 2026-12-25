# B-14 draft: terminal cleanup audit + remote auth plan

Date: 2026-12-06. Plan draft only. No remote surface is built here.
Slice: `.agents/work/slices/B-14.md:24-28,45` (PTY test intent; remote = plan only).
Foundation row: `docs/framework-foundation.md:150` (B-14, depends B-12).

## Part 1 — Terminal cleanup audit (evidence first)

Method: read `apps/cli/src/tui/shell/signals.ts`, its caller, main/repl entry
points, and grepped `apps/cli/src` for signals, `exit`, `unmount`, and crash
handlers. "Restored" below means code in this repo does it, or it delegates to
Ink unmount (stated plainly where so). 12 rows audited.

| #   | Exit path                                                                                                                                      | Terminal restored?                                                                                                | Evidence / gap                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | TUI `SIGTERM`                                                                                                                                  | Delegated to Ink. Abort run, then Ink `exit`.                                                                     | Funnel: `apps/cli/src/tui/shell/signals.ts:1,30`. Abort-then-exit: `signals.ts:4-10`, comment `signals.ts:3` ("let Ink restore terminal state on unmount"). Installed: `apps/cli/src/tui/shell/shell-view.tsx:83-86`. Unsubscribe removes listeners: `signals.ts:32-35`. **Gap:** app code itself leaves alt-screen/raw mode to Ink; no app-level restore seen.                                                                                                                                            |
| 2   | TUI `SIGHUP`                                                                                                                                   | Same as row 1.                                                                                                    | `signals.ts:31` (install), same `terminateTui`. **Gap:** no SIGHUP handler in headless/REPL paths (see rows 7-8). Windows delivery unproven: probe records SKIP, `.agents/work/probes/pty-exit.ts:133-140`.                                                                                                                                                                                                                                                                                                |
| 3   | TUI Ctrl+C keypress                                                                                                                            | 1st press: abort only, terminal kept (correct). 2nd within 1s: exit via Ink.                                      | `exitOnCtrlC:false` (Ink does not pre-empt): `apps/cli/src/tui/shell/bootstrap.tsx:43`. Keypress: `apps/cli/src/tui/input/index.ts:26`. 1s window: `apps/cli/src/tui/state/state.ts:82-89`. Interrupt -> exit effect: `input/index.ts:235-238`; abort effect: `input/index.ts:242`. Effects drained: `apps/cli/src/tui/shell/use-effects.ts:54-59`. **Gap:** OS `SIGINT` sent to the TUI process has no handler in `shell/signals.ts:1` (only SIGTERM/SIGHUP) — delivery-to-unmount unproven in code read. |
| 4   | TUI Ctrl+D keypress                                                                                                                            | Exits only if composer empty and not running; else deletes forward (no exit).                                     | `apps/cli/src/tui/input/index.ts:37-45` (guard at 41-42, exit effect at 44). **Gap vs slice test intent** (`.agents/work/slices/B-14.md:24` names Ctrl+D): "running or editing" Ctrl+D never exits.                                                                                                                                                                                                                                                                                                        |
| 5   | TUI `/exit` command                                                                                                                            | Ink `exit` (delegated restore).                                                                                   | `apps/cli/src/tui/input/commands.ts:34-35` -> exit effect `use-effects.ts:57-59`.                                                                                                                                                                                                                                                                                                                                                                                                                          |
| 6   | TUI normal unmount / host end                                                                                                                  | Mouse tracking switched off by app cleanup; Ink unmount via `waitUntilExit`; host finally closes recorder/reader. | Mouse on: `apps/cli/src/tui/shell/terminal-input.ts:26`; off in cleanup: `terminal-input.ts:40-43`. `waitUntilExit`: `bootstrap.tsx:41-56`. Host finally: `apps/cli/src/main.ts:359-362`. Alt-screen is on by default: `bootstrap.tsx:44`, gated by TTY check `main.ts:317-321`.                                                                                                                                                                                                                           |
| 7   | Headless one-shot `SIGINT` / `SIGTERM`                                                                                                         | No Ink/alt-screen held. Abort + exit code (130/143); finally removes listeners, closes recorder/reader.           | Handlers: `main.ts:391-400`. Codes: `main.ts:407-411`. Finally cleanup: `main.ts:419-424`. **Gap:** no `SIGHUP` handler on this path.                                                                                                                                                                                                                                                                                                                                                                      |
| 8   | Classic REPL `SIGINT`                                                                                                                          | 1st: abort. **2nd within 1s: `process.exit(130)` directly — gap.**                                                | `apps/cli/src/repl.ts:14-22` (exit at :17). Normal-return finally removes listener: `repl.ts:111-113`. **Gap:** direct `process.exit` bypasses that finally and the host finally (`main.ts:428-431`), so recorder/reader close is skipped on this path.                                                                                                                                                                                                                                                    |
| 9   | Classic REPL normal / EOF-error return                                                                                                         | Listener removed in finally; host closes recorder/reader. No raw/alt mode held.                                   | `/exit` return and prompt-error return: `repl.ts:35-38`. Finally: `repl.ts:111-113`; host: `main.ts:426-431`.                                                                                                                                                                                                                                                                                                                                                                                              |
| 10  | Pre-TUI early exits in `main.ts` (arg/version/help/replay/models/doctor/prompt-file/list-tools/connect-view/print-model/dry-run/recorder-open) | N/A — no TUI entered yet (TTY gate not yet passed).                                                               | Sites: `main.ts:64-72,75-82,85-97,100-111,114-120,123-135,142-146,151-155,159-161,164-189,287-294`. `process.on("exit")` hooks exist for connect/watch: `main.ts:157,196-198`.                                                                                                                                                                                                                                                                                                                             |
| 11  | Crash / error paths                                                                                                                            | Partial. Headless error: exit code + finally cleanup. TUI throw: host finally only. **No crash handler found.**   | Headless catch/finally: `main.ts:409-424`. TUI try/finally: `main.ts:324-362`. Grep of `apps/cli/src` for `uncaughtException\|unhandledRejection\|SIGQUIT` found none. **Gap:** a crash before Ink unmount has no app-level restore; relies on Ink/process death. `SIGKILL`/power loss cannot run cleanup at all — no guarantee possible there.                                                                                                                                                            |
| 12  | Test harness stop (not product)                                                                                                                | Fake streams: unmount + `waitUntilExit` + stream end. Proves sequences, not a real terminal.                      | `apps/cli/src/tui/test-harness/verify-tui.tsx:333-341`. `verify-interface.ts (removed):4-10` renders into a fake TTY; its `process.exitCode` is at `verify-interface.ts (removed):319`. Probe uses pipes, not a PTY: `.agents/work/probes/pty-exit.ts:38-42`; real-PTY check is SKIP: `pty-exit.ts:194-198`.                                                                                                                                                                                                   |

### Gaps to close before REQ-010 can be claimed on every path

1. Real PTY proof missing (probe SKIP above): SIGTERM/SIGHUP + Ctrl+D on a
   real allocation, asserting alt-screen leave + raw-mode off.
2. REPL 2nd Ctrl+C `process.exit(130)` bypasses cleanups (row 8).
3. No `SIGHUP` outside the TUI; no TUI `SIGINT` process handler (rows 2,3,7).
4. No `uncaughtException`/`unhandledRejection` handler in `apps/cli/src` (row 11).
5. Restore is delegated to Ink (`signals.ts:3`); only mouse-off is app-owned
   restore code seen (`terminal-input.ts:40-43`).

## Part 2 — Remote auth plan (plan only, gated)

### Gate — D-12 stays shut

- D-12: "No remote surface until Wave 1 injection work and Wave 2 auth and
  isolation pass" — `docs/framework-foundation.md:26,63`. Blocks S3-S8 and
  any real remote client (`framework-foundation.md:63`).
- This draft and any plan row do **not** open the gate. A remote tranche may
  be sliced only after Wave 1 + Wave 2 evidence is recorded green; F-01 owns
  the S3-S8 tranche plan and ships no code (`framework-foundation.md:200-202`).
- Honest record gap: `docs/framework-foundation.md:71` says D-08..D-24
  readings live in `.agents/work/doc-issues.md`, but that file's table holds
  only D-01..D-07 (`doc-issues.md:7-13`); grep for D-12/D-19 there finds
  nothing. Cite the foundation readings, not doc-issues, for D-12/D-19.

### D-19 constraints that bind any remote design

- Untrusted tools/plugins denied until annotated (R6), and allow-always
  approvals expire (R26): `docs/framework-foundation.md:67` (C-03/C-05 at
  `:163,165`). Remote rule: authentication never grants approval rights;
  allow-always stays scoped, expiring, and ledger-written, server-side.

### Existing loopback baseline (fact, not a remote design)

- Default bind `127.0.0.1`: `apps/server/src/config.ts:16`. Token from env
  or generated UUID: `config.ts:21-24`. Approve defaults to deny:
  `config.ts:30`.
- Bearer check with constant-time compare: `apps/server/src/http.ts:5-15`.
- Only `GET /health` is public; everything else 401 before the handler:
  `apps/server/src/router.ts:19-28`. No Origin/Host check is seen in that
  pre-handler block (`router.ts:14-28`).

### Plan for a future remote surface (each item waits for the D-12 gate)

- **Authentication:** authenticate at the boundary, before any session/run/
  approval handler. Per-client, short-lived tokens (not one shared permanent
  token); constant-time verify; tokens never in URLs, logs, or error bodies.
  Refuse a non-loopback bind started without a token source. One fixed 401
  body for missing/malformed/wrong token (pattern today: `router.ts:23-27`).
- **Token scoping/expiry:** each token binds to one client identity, an
  expiry (max lifetime to be decided in the tranche plan), rotation, and
  revocation. Roles enforced in kernel/server policy, not by hiding client
  UI: observer = read events/metadata only (no run, approve, restore,
  delete); controller = full, still policy-gated. A token only reaches
  sessions its client created — cross-client access denies.
- **Transport security:** TLS required for any non-loopback bind; plain HTTP
  only on loopback; no plaintext downgrade fallback. TLS termination point
  (server vs operator proxy) and certificate operator are open decisions.
- **Origin checks (browser clients):** allowlist `Origin` before accepting
  credentialed requests; no wildcard-with-credentials; also validate `Host`
  to stop DNS-rebinding against loopback. Non-browser clients authenticate
  by token and are not Origin-checked. Exact policy belongs to the web tranche.
- **Unauthenticated refusal (REQ-022 intent, `.agents/work/requirements.md:28`):**
  refuse before state change — no session create/read/list, no run, no
  checkpoint, no approval. Tranche tests must cover: missing header, wrong
  token, malformed header, valid-token-other-client, unauthenticated stream
  subscribe, plus a valid-token control — each asserting unchanged state.

### Open decisions before any remote slice

1. Record/confirm the D-12 row (doc-issues gap above).
2. Token issuance, expiry length, rotation/revocation owner/operator.
3. TLS termination point + certificate operator; sandbox/isolation level
   for the first tranche (Wave 2 evidence).
4. Browser Origin allowlist rules; observer-role enforcement point.
