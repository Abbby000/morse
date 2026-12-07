---
name: morse-server
description: Use when you change the headless server in apps/server, including routes, session create and delete, SSE event streams, run endpoints, checkpoint endpoints, bearer auth, cwd containment, or server config from env vars.
---

# morse server

Read `apps/server/README.md` first.
Read `docs/server-runtime.md` for the route contract.
Routes live in `src/router.ts`.
Config lives in `src/config.ts`.
Sessions live in `src/sessions.ts`.
Streams and auth live in `src/http.ts`.

## Shape

`createMorseServer(options)` builds one runtime.
It builds one session store wrapper.
It serves HTTP through Bun.
The server is a second consumer of core `onEvent`.
It adds no agent engine of its own.

Each session owns one agent.
Each agent gets fresh deps from `buildAgent` in `src/sessions.ts`.
Model, credentials, and catalog come from the active remote deps.
Filesystem, shell, and shell kind come from the local adapter.
Tools and instructions come from `CoreRuntime`.
Capabilities and sandbox come from server composition.
A fresh world model is created per session.

## Config

`resolveServerConfig` reads options first.
It reads env vars second.
Defaults fill the rest.

| Setting     | Option       | Env var             | Default         |
| ----------- | ------------ | ------------------- | --------------- |
| Host        | `host`       | `MORSE_HOST`        | `127.0.0.1`     |
| Port        | `port`       | `MORSE_PORT`        | `4123`          |
| Root        | `cwd`        | none                | process cwd     |
| Token       | `apiToken`   | `MORSE_API_TOKEN`   | generated UUID  |
| Session dir | `sessionDir` | `MORSE_SESSION_DIR` | none, in memory |

A blank token counts as missing.
A generated token sets `tokenGenerated` and prints for the operator.
Remote deps come from connect when supplied.
Without connect, Codex supplies model, credentials, and catalog.
Approval defaults to a callback that always returns false.

## Routes

`GET /health` is public.
It returns `{ ok: true }`.
Every other route needs the bearer token.
Auth runs in the handler before route work.
A wrong token returns 401 with a `www-authenticate` header.
Token compare uses `timingSafeEqual` after a length check.
Keep that order.
Do not compare tokens with string equality.

Session routes are list, create, read, and delete.
Create accepts `{ cwd?, model?, effort? }`.
It returns 201 with id, cwd, model, and effort.
Read returns the same metadata shape.
Unknown session id returns 404.

Run route is `POST /sessions/:id/runs`.
Body must carry a non-empty string `prompt`.
Missing prompt returns 400.
Busy session returns 409.
A second run on one session is never queued.

Checkpoint routes hang off one session.

- `GET` lists checkpoint refs.
- `POST` creates a checkpoint and returns 201.
- `POST` with an id restores that checkpoint.
- `DELETE` prunes checkpoints.
  Query `keep` sets how many stay.
  Default keep is 10.

## cwd trust boundary

Session cwd is the main attack path in this server.
`sessionDirectory` in `src/sessions.ts` runs the request value through checks.
Core `resolveInside` runs first.
Then `realpath`.
Then `stat`.
The result must be an existing directory inside the server root.

Keep all three steps.
`resolveInside` alone stops lexical escapes.
`realpath` stops symlink and junction escapes.
`stat` proves a directory exists.
A test exists for junction escape.
Do not weaken it for a failing test.

Approval cwd falls back to the session cwd.
That fallback lives in `buildAgent`.
Keep it.
Approval callbacks receive a real directory, never an empty string.

## SSE streams

Run responses stream `data: {json}` frames.
Each frame ends with a blank line.
Headers are `text/event-stream`, `cache-control: no-cache`, and `x-accel-buffering: no`.
The server sets Bun `idleTimeout: 0`.
Quiet streams stay open.

The events route fans live events out to subscribers.
It opens with a `: connected` comment frame.
Bun will not resolve an empty stream fetch until idle timeout without that first frame.
Keep the comment.

Subscribers see live events only.
There is no replay buffer on this route.
Clients that need history use checkpoints or recordings.
Do not add replay here without a bounded buffer plan.

A run aborts when its HTTP request disconnects.
Session delete aborts all run controllers for that session.
It closes all subscribers.
Entry cleanup runs in a `finally` block.
Keep run handles in the session run set until then.

## Sessions on disk

Without a session dir, the session map is in memory.
With a session dir, create writes one JSON file per session.
Checkpoints live under a `.checkpoints` folder.
Startup restores saved session files.
Each restored session rebuilds its agent.
Restore of checkpoint history happens inside agent creation paths.
Read `src/sessions.ts` restore code before you change startup.

Delete removes the session file and checkpoint directory.
Prune with no store returns zero.
Prune keep values that are not finite fall back to 10 in the router.
Keep that guard.
`Number("abc")` is NaN and must not reach the store.

## Event contract trap

The server forwards `AgentEvent` values unchanged.
New event types flow through with no server change.
`run_complete` carries stop reason, usage, duration, model, and context percent.
Clients render from those fields.
Do not invent server-only event shapes on these routes.
Protocol envelopes belong to the session protocol work, not this router.

## Tests to run

```
bun test apps/server
bun scripts/smoke-server.ts
bun run boundaries
bun run check
```

Set `MORSE_API_TOKEN` before the smoke script.
Smoke checks health, auth rejection, session CRUD, event subscription, run validation, SSE content type, models, and 404 responses.
