# Client conformance testing

Owns: the one suite every client kind must pass, so "thin client" is a
tested property rather than a founding intention.

## Suite shape

The fake surface harness (Part 2) already speaks only the public
protocol. Conformance extends it per kind with a `--surface` selector:
the same scenario scripts (prompt → tool calls → approvals → steer →
complete) run against `cli`, `web`, and `desktop` attachments, and
assert identical kernel-visible outcomes. Rendering assertions stay
kind-local (frames for CLI, DOM for web/desktop); protocol assertions
are shared verbatim.

## Required cases

- Handshake accept/reject and profile negotiation per kind.
- Attach, run, disconnect, reattach by sequence — no gaps, no dupes.
- Approval round-trip: request renders, answer reaches kernel, scoped
  allow-always expiry honoured.
- Observer refusals (web/desktop): approve and steer refused + ledgered.
- Async tool lifecycle: queued/started/progress/completed rendering,
  cancel queued (never starts), cancel running (tree killed).
- Steering: applied at safe point, deferred mid-tool-round, marker
  visible in transcript, ledger entry present.
- Budgets: transcript bound under long replay; idle/peak memory and
  render-rate checks reuse the perf-budget gate (Part 4).
- Terminal discipline for CLI: restored screen after signals (Part 2).

## Anti-drift rules

A kind may not pass by special-casing the suite: scenarios assert
kernel-ledger outcomes, not client internals. New protocol events land
with conformance cases in the same slice, or the event is not done.
Bundle audits (web/desktop) assert no dispatch/policy code ships
client-side.

## Proof obligations

Suite green for `cli` today; `web` and `desktop` selectors must exist
(stubbed red) before their tranches start, so the target is visible
from day one rather than retrofitted.
