# Protocol package split and sole-adapter decision

**Status.** Accepted (direction); execution sequenced in Wave 0.

## Context

Protocol types live in `packages/core/src/protocols/` today.
The server speaks REST and SSE.
It does not dispatch the session protocol.
The 100x wave plan (`Temp/100x/08-waves-and-dependencies.md`) puts a protocol
package split first on the serial spine: `P0 -> P1 -> P2 -> P4 -> C1 -> C3 -> C4`.
The parity audit (`Temp/parity-index-2026-12-09.md`) confirmed the session
protocol is types-only with no handler.
The same audit found three independent stale claims around tool output caps.
On 2026-12-09 the operator directed that opencode stop being an adapter.
Codex is the sole current adapter until Morse serves its own adapter from its
own control plane.

## Decision

P0 creates `packages/protocol` (`@morse/protocol`).
It owns the session protocol, the execution protocol, and their schemas.
Core imports migrate to the new package in the same change.
The core shim is deleted in the same change.
No compatibility layer is kept.
Until P0 lands, no new protocol shapes are added under core.
Work that needs the protocol (P2 session handler) builds against the current
types and migrates with P0.
`packages/adapters/codex` is the sole adapter for now.
Connect keeps its Anthropic, OpenAI, and Gemini protocol encoders.
Providers that need a hosted control plane wait for the Morse server.

## Consequences

P0 updates `architecture.json`, `scripts/api-snapshot.json`, and `modules.json`
in its own commit.
P1 and P2 pause if P0 changes a protocol shape, per the stop-the-line rules
in `Temp/100x/08-waves-and-dependencies.md`.
A moved type that breaks a boundary fails the boundaries gate immediately.

## Evidence

- `Temp/parity-index-2026-12-09.md` — claim parity for 00-05b and 100x/00-10.
- Commit `770dae8` — opencode adapters removed; Codex sole adapter.
- Commit `f48c610` — kernel `runTurn` wired; first P4 seam on the spine.
