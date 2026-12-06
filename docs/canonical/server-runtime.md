# Headless server runtime contract

This document describes the server in `apps/server` (`@morse/server`).
Read [Headless server](server.md) for the design and host setup.

Start the server with `bun run server`.
The server binds to `127.0.0.1` by default.
Set `MORSE_HOST` to change the host.
Set `MORSE_PORT` to change the port.
The default port is 4123.
Set `MORSE_API_TOKEN` to set the API token.
Set `MORSE_SESSION_DIR` to persist sessions to disk.

## Routes

| Route                                     | Method | Behavior                                                                                                                                        |
| ----------------------------------------- | ------ | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| `/health`                                 | GET    | Returns `{ ok: true }`. Public. No token needed.                                                                                                |
| `/models`                                 | GET    | Returns the live catalog from the active remote deps. Codex or connect supplies the catalog. Provider failure returns 502.                      |
| `/sessions`                               | GET    | Lists session metadata.                                                                                                                         |
| `/sessions`                               | POST   | Creates a session from `{ cwd?, model?, effort? }`. Returns 201 with `{ id, cwd, model, effort }`. Bad cwd returns 400.                         |
| `/sessions/:id`                           | GET    | Returns session metadata. Unknown id returns 404.                                                                                               |
| `/sessions/:id`                           | DELETE | Cancels in-flight runs. Closes event subscriptions. Removes the session. Returns 204.                                                           |
| `/sessions/:id/events`                    | GET    | Subscribes to session `AgentEvent` values over SSE. Unknown id returns 404.                                                                     |
| `/sessions/:id/runs`                      | POST   | Runs `{ prompt }`. Returns 200 with SSE frames of `AgentEvent` values. No prompt returns 400. Unknown id returns 404. Busy session returns 409. |
| `/sessions/:id/checkpoints`               | GET    | Lists checkpoints for the session. Unknown id returns 404.                                                                                      |
| `/sessions/:id/checkpoints`               | POST   | Creates a checkpoint. Returns 201 with `{ checkpoint }`. Unknown id returns 404.                                                                |
| `/sessions/:id/checkpoints/:checkpointId` | POST   | Restores a checkpoint. Returns `{ ok: true, id, checkpointId }`. Unknown checkpoint returns 404. Unknown id returns 404.                        |
| `/sessions/:id/checkpoints`               | DELETE | Prunes checkpoints. Query `keep` sets how many checkpoints stay. The default keep value is 10. Returns `{ pruned }`. Unknown id returns 404.    |

A run streams `data: {json}` frames.
Each frame ends with a blank line.
The frames come from the core `onEvent` callback.
The response carries `text/event-stream`, `cache-control: no-cache`, and `x-accel-buffering: no`.
The server reuses `AgentEvent` unchanged.
The `run_complete` event carries `stopReason`, `usage`, `durationMs`, `model`, and `contextPercent`.
The events route fans the same frames out to every subscriber on the session.
It opens with a `: connected` comment frame.
Bun does not resolve a fetch for an empty SSE stream until its idle timeout.
The server sets `idleTimeout: 0`.
Quiet streams stay open.
A subscriber sees live events only.
It does not replay earlier events.

## Safety defaults

- Every route except `/health` requires `Authorization: Bearer <token>`. A wrong token returns 401 before any handler runs. The server generates a token at startup when neither `apiToken` nor `MORSE_API_TOKEN` is set. It prints the token for the operator. Comparison uses `timingSafeEqual`.
- Session `cwd` is a trust boundary. `POST /sessions` runs `cwd` through core `resolveInside`. It then runs `realpath` and `stat`. A request may only select an existing directory inside the server root.
- Approval denies by default. Core policy allows only read-only commands. Mutating commands reach the host callback. The callback denies unless the caller supplied one.
- Deleting a session aborts every active run controller for that session. A run also aborts when its HTTP request disconnects.
- `turn_limit` and `context_limit` return the last assistant text with the explicit stop reason.

## Sessions on disk

Without `MORSE_SESSION_DIR`, the session map is in memory.
With `MORSE_SESSION_DIR`, the server stores one file per session in that directory.
It stores checkpoints under a `.checkpoints` folder in that directory.
The server restores session files on startup.
Deleting a session removes its session file and checkpoint directory.

## Not implemented

- Webhook mapping
- Cloud isolation
- A second provider path outside Codex and connect
- Caller-specific API keys

## Verification

- Run `bun test apps/server` to prove route behavior, auth, cwd containment, cancel on delete, the busy session 409, event fan-out, and close on delete.
- Run `bun scripts/smoke-server.ts` with `MORSE_API_TOKEN` set to drive a live server over HTTP. The script checks health, anonymous rejection, session list, create, read, delete, event subscription, run validation, SSE content type, models, and 404 responses.
- Run `bun scripts/check-boundaries.ts` to check the package layer.
