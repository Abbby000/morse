# Part 2 — Protocol and surfaces

Question this part answers: can any client — today’s TUI, tomorrow’s web
or phone client — drive the kernel over a stable contract while holding
zero agent logic?

The process shape is a launcher, a long-lived kernel, and a thin client
over a local socket. Closing the client window leaves the session alive
in the kernel. Everything a surface needs exists as protocol: twelve
session commands, versioned events, and an execution protocol whose
requests cannot even be framed without an allowing policy decision
from Part 1.

## Files in this folder

- `01-session-protocol.md` — commands and events of the session surface.
- `02-execution-protocol.md` — action framing and the ten gate steps.
- `03-schema-and-handshake.md` — boundary validation and version rules.
- `04-kernel-process.md` — the long-lived process that hosts sessions.
- `05-local-socket-backend.md` — attach, detach, and resume-by-sequence.
- `06-thin-tui-client.md` — a TUI that paints first and asks later.
- `07-client-budgets.md` — memory and render-rate ceilings for clients.
- `08-terminal-cleanup-remote-auth.md` — restore discipline and the
  gated remote-auth plan.
- `09-session-links-not-forks.md` — tap, borrow, and delegate across
  sessions by reference instead of forking (proposed).

## Slice order inside the part

Protocol types and boundary validation first, then golden transcripts
and the fake-surface harness, then launcher/kernel/socket process
model, then the thin client on top, then budgets and cleanup. The thin
client waits for Part 1's invariant exit so it attaches to a kernel
that already enforces the rules.

## Exit gate

The existing TUI runs through the protocol with no behaviour change,
holds no agent logic, repaints at budget, and leaves the terminal
restored on every exit. Remote surfaces remain plan-only until their
wave gates pass (see Part 4's later-surfaces file).
