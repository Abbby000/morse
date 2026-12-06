# Desktop client

Status: target design (tranche S5), strictly after the web client is
proven. The desktop kind packages the web client; it adds no new agent
surface and no new protocol.

## Role

One kernel per machine, launched and supervised by a desktop shell:
window chrome, tray presence, OS notifications, and credential storage
in the OS keychain. Everything conversational — prompts, approvals,
steering, transcripts — is the web client unchanged.

## Technical shape

- Shell spawns/attaches the local kernel (Part 2 launcher rules) on a
  loopback-only endpoint with a per-launch local token; the web UI
  loads from that origin and nowhere else.
- Notifications translate kernel events (run finished, approval
  pending, budget trip) into OS notifications; clicking one focuses the
  existing window and reattaches by sequence — no deep-link state lives
  in the notification payload.
- Credentials: provider keys stay in connect's encrypted store; the OS
  keychain holds only the local launch token and any refresh material,
  referenced by id, never copied into web storage.
- Updates: shell and kernel versions move together; a version skew
  shows a plain "update required" state instead of a half-working UI,
  because the handshake (Part 2) will refuse mismatched majors anyway.

## Lifecycle

Closing the window hides to tray; quitting the app offers stop-kernel
vs leave-running, defaulting to leave-running (sessions survive, same
rule as CLI). Crash of the shell never kills the kernel.

## Proof obligations

Conformance suite as `desktop`, plus packaging checks: loopback-only
listen, no remote origin accepted, keychain round-trip, and
kill-shell-survive-kernel test.
