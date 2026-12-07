# CLI client

Status: shipping today as the classic renderer plus Ink TUI; the thin
protocol client is the Part 2 slice in flight.

## Role

The terminal client is the reference surface: every protocol feature
must be paintable here first, because it is the cheapest place to see
state corruption (frames either line up or they visibly do not).

## Technical shape

- Launcher starts or attaches to the kernel process, then opens the
  local socket; closing the window leaves the session alive.
- First frame paints before connect completes; events fold through one
  reducer into view state; the transcript stays bounded.
- Input: type-ahead queue while a run is locked (submits FIFO on
  finish), slash-command catalog, approval view keyed by request id,
  shared remembered-pattern approvals with the classic approver.
- Signals: SIGTERM/SIGHUP funnel to one cleanup callback; Ink restores
  the terminal. Known gaps from the B-14 audit belong to Part 2's
  cleanup file (REPL exit-130 bypass, no crash handler).
- Headless modes: one-shot plain/JSON output and `--doctor` diagnostics
  reuse the same kernel link with no TUI in between.
- Hot reload path: watch mode hands history between agent instances via
  snapshot while the client keeps painting.

## Budgets

CLI carries the measured baselines: idle/peak RSS and render rate under
`scripts/check-perf-budgets.ts` (Part 2 budgets file). Long sessions
compact kernel-side; the client never retains unbounded history.

## Proof

Driven-frame tests (fake TTY) cover render, approvals, themes, and
signal cleanup; conformance file in this folder defines the shared
suite this client must pass as `cli`.
