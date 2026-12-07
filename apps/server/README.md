# @morse/server

The server is the headless host.
It exposes the agent loop over HTTP and SSE.
It builds one agent per session from injected deps.
It reuses core `AgentEvent` values unchanged.
It is a second consumer of `onEvent`, not a new engine.

Read the skill in `.agents/skills/morse-server/SKILL.md` before you change routes, sessions, or auth.
Read `docs/canonical/server-runtime.md` for the full route contract.

## Start here

| Task                 | Read first                                          |
| -------------------- | --------------------------------------------------- |
| Config and env       | `src/config.ts`                                     |
| Routes               | `src/router.ts`                                     |
| Sessions and restore | `src/sessions.ts`                                   |
| SSE streams          | `src/http.ts`                                       |
| Entry point          | `src/index.ts` (`createMorseServer`), `src/main.ts` |
| Types                | `src/types.ts`                                      |

Start the server with `bun run server`.
The default bind is `127.0.0.1` on port 4123.
Set `MORSE_HOST` and `MORSE_PORT` to change the bind.
Set `MORSE_API_TOKEN` to set the token.
Set `MORSE_SESSION_DIR` to persist sessions to disk.

## How to change code here

Add a route in `src/router.ts`.
Keep auth in `src/http.ts`.
Every route except `/health` needs the bearer token.
Auth runs before the handler.
Compare tokens with `timingSafeEqual`.

Treat session `cwd` as a trust boundary.
Run it through core `resolveInside`, then `realpath`, then `stat`.
A client may select only an existing directory inside the server root.

Approval denies by default.
Mutating commands reach the host callback in `src/config.ts`.
The callback denies unless the caller supplied one.

Session delete aborts active runs.
It closes subscribers.
It removes the session file and checkpoint directory when disk persistence is on.

## Tests

```
bun test apps/server
bun scripts/smoke-server.ts
bun run boundaries
bun run check
```

Set `MORSE_API_TOKEN` before you run the smoke script.
