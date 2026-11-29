# Headless server runtime contract

This describes the server implemented in `packages/server` (`@morse/server`). The code is uncommitted in this worktree, so [server.md](server.md) still describes the plan at HEAD. Merge this file into `server.md` when the server lands.

Start it with `bun run server`. It binds to `127.0.0.1` by default. `MORSE_HOST` and `MORSE_PORT` override the bind, and the default port is 4123.

## Routes

| Route                  | Method | Behaviour                                                                                                                                  |
| ---------------------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `/health`              | GET    | `{ ok: true }`. Public, no token needed.                                                                                                   |
| `/models`              | GET    | Live catalog through the Codex adapter. 502 on provider failure.                                                                           |
| `/sessions`            | GET    | List session metadata.                                                                                                                     |
| `/sessions`            | POST   | Create `{ cwd?, model?, effort? }`. 201 with `{ id, cwd, model, effort }`. 400 for a bad cwd.                                              |
| `/sessions/:id`        | GET    | Session metadata. 404 when unknown.                                                                                                        |
| `/sessions/:id`        | DELETE | Cancel in-flight runs, close event subscriptions, and remove the session. 204.                                                             |
| `/sessions/:id/events` | GET    | Subscribe to the session's `AgentEvent`s over SSE. 404 for unknown id.                                                                     |
| `/sessions/:id/runs`   | POST   | Run `{ prompt }`. 200 with SSE frames of `AgentEvent`s. 400 without a prompt, 404 for unknown id, 409 when that session already has a run. |

A run streams `data: {json}\n\n` frames from the core's `onEvent` callback. The response carries `text/event-stream`, `cache-control: no-cache`, and `x-accel-buffering: no`. The server reuses `AgentEvent` unchanged, so `run_complete` still carries `stopReason`, `usage`, `durationMs`, `model`, and `contextPercent`. The events route fans those same frames out to every subscriber on the session. It opens with a `: connected` comment frame because Bun does not resolve a fetch for an empty SSE stream until its idle timeout. The server sets `idleTimeout: 0` so quiet streams stay open. A subscriber sees live events only. It does not replay earlier events.

## Safety defaults

- Every route except `/health` requires `Authorization: Bearer <token>`. A wrong token gets 401 before any handler runs. The server generates a token at startup when neither `apiToken` nor `MORSE_API_TOKEN` is set, and prints it for the operator. Comparison uses `timingSafeEqual`.
- Session `cwd` is a trust boundary. `POST /sessions` runs it through core's `resolveInside`, then `realpath` and `stat`. A request may only select an existing directory inside the server root. This closes the path a caller would otherwise use to point the agent at any host directory.
- Approval is deny by default. Core's audited policy allows only read-only commands. Mutating commands reach the host callback, which denies unless the caller supplied one.
- Deleting a session aborts every active run controller for that session. A run also aborts when its HTTP request disconnects.
- `turn_limit` and `context_limit` return the last assistant text with the explicit stop reason.

## Not implemented

- Durable sessions. The session map is in memory.
- Webhook mapping, cloud isolation, a second provider, and caller-specific API keys.

## Verification

- `bun test packages/server` proves route behaviour, auth, cwd containment including a junction escape, cancel-on-delete, the busy-session 409, and event fan-out with close on delete.
- `bun run scripts/smoke-server.ts` drives a live server over HTTP with `MORSE_API_TOKEN` set. It checks health, anonymous rejection, session list, create, read, delete, event subscription, run validation, SSE content type, models, and 404s.
- `bun scripts/check-boundaries.ts` checks the package layer.
