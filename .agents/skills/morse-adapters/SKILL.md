---
name: morse-adapters
description: Use when you change the Codex adapter auth, catalog, request encoding, or SSE folding in packages/adapters/codex, or the local filesystem, shell runner, platform detection, sandbox enforcement, or file session store in packages/adapters/local.
---

# morse adapters

Adapters implement core ports.
Core types stay neutral.
Wire types and OS types stay here.
Hosts compose adapters into `Deps`.
Read `packages/adapters/codex/README.md` or `packages/adapters/local/README.md` for the half you touch.

## Codex adapter map

| File              | Owns                                                       |
| ----------------- | ---------------------------------------------------------- |
| `src/config.ts`   | `CODEX_BASE_URL`, `CLIENT_VERSION`, `defaultAuthFile`      |
| `src/auth.ts`     | Token source, refresh, write-back                          |
| `src/models.ts`   | Catalog fetch, `fetchModels`, `listModels`                 |
| `src/provider.ts` | Request encoding, SSE fold, `requestTurn`, `encodeHistory` |
| `src/sse.ts`      | Pure SSE frame parser, `parseSse`, `SseFrame`              |

`codexAdapter` in `src/index.ts` fills every remote slot.
Hosts that need one slot import that function directly.
Hosts that need all slots use the object.

## Codex auth rules

Auth file defaults to the Codex CLI file under the user profile.
`auth_mode` is `chatgpt` for ChatGPT login.
Token keys are id token, access token, refresh token, and account id.
Account id comes from token data.
Fallback is the JWT claim for chatgpt account id.

Refresh is single-flight.
Concurrent callers await one promise.
Use the access token when expiry is more than 60 seconds away.
Otherwise refresh first.

Write-back rules are strict.

1. Write only when the response carries a new refresh token.
2. Preserve `auth_mode`, `OPENAI_API_KEY`, and all other top level keys.
3. Write to a temp file, then rename.
4. Write only if the file still holds the refresh token you used.
   That compare-and-swap protects a concurrent Codex CLI refresh.
5. Write nothing when no new refresh token arrives.

On HTTP 401, core invalidates the credential source.
Your next `access()` re-reads the file.
It refreshes once.
Core retries the request once.
Do not add a second retry loop here.
Double retry hides real auth failures.

Never log token values.
Doctor checks read health without printing secrets.
Tests must use fake auth files in temp folders.

## Codex catalog rules

Catalog fetch hits the live account endpoint.
`fetchModels` returns `ModelInfo` values for core.
Selection logic stays in core.
This adapter only fetches and maps fields.

Map every field core needs.
Fields are slug, display name, context window, auto compact limit, base instructions, reasoning levels, priority, and API support.
A null auto compact limit is valid data.
Core falls back to context window minus headroom.
Do not invent a numeric limit for null.

Slugs and effort levels come from the live catalog.
Hardcoded lists break when the catalog changes.
Review models stay in the catalog data.
Core filtering decides defaults.
This adapter must not filter silently.

## Codex provider rules

`requestTurn` is the only wire aware entry.
It builds the Responses request body.
Streaming is mandatory.
The backend never returns a non-streaming body.
Body fields include model, stream true, instructions, input items, tool definitions, tool choice auto, parallel calls false, reasoning effort and summary, store false, and prompt cache key.

SSE frames parse in `sse.ts`.
That parser is pure.
Bytes in, frames out.
No state beyond the current buffer.

Folding lives in `provider.ts`.
It turns frames into text deltas, reasoning deltas, tool calls, opaque reasoning, and usage.
Tool arguments parse exactly once here.
Bad JSON becomes `argsError` on the call.
Core turns that into a failed tool result.
Do not throw on bad tool JSON.

Opaque reasoning rides on the assistant history item.
Core replays it through `TurnRequest` history.
This adapter stores it during folding.
It sends it back on later turns.
Store false means the backend may require that replay.
Keep the payload even when one probe showed success without it.

Stall watchdog timeouts live here.
Tests override stall time through `TurnRequest`.
Do not hardcode a stall value that tests cannot shrink.

## Local adapter map

| File                   | Owns                                                 |
| ---------------------- | ---------------------------------------------------- |
| `src/fs.ts`            | `nodeFileSystem`, node filesystem implementation     |
| `src/platform.ts`      | `resolveShell`, `shellInvocation`, platform branches |
| `src/runner.ts`        | `spawnCommandRunner`, output caps, abort kill        |
| `src/session-store.ts` | `createFileSessionStore`, atomic checkpoint files    |

`localAdapter` in `src/index.ts` fills every local slot.
Hosts call `spawnCommandRunner(sandbox)` when they hold a policy.
Default runner has no sandbox policy argument.
Both forms go through the same spawn path.

## Shell rules

Platform branching lives in `platform.ts` only.
Other files call `resolveShell()` once at composition.
On Windows, search Git Bash at known paths first.
Then fall back to PowerShell.
On other platforms, shell kind still resolves through this file.
Test on the platform you have.
State the platform in your report.

Shell cache exists for tests.
`_resetShellCacheForTests` clears it.
Do not export new cache controls for production code.

Commands run with an argument array.
Never use `shell: true` for tool commands.
A command string must not gain flag meaning by passing through a shell parser.
The bash tool in core already checks approval before this runner sees work.
This adapter still enforces timeout, output cap, and kill.

Abort kills the child.
On Windows, abort kills the process tree.
Signal-only kill leaves grandchildren alive on Windows.
Test abort with a long running child.
Output cap is enforced here.
`MAX_OUTPUT_CHARS` in the runner bounds what reaches the model.
Raise it only with a context budget reason.

## Filesystem rules

`nodeFileSystem` implements core `FileSystem`.
File tools in core resolve paths before calling fs methods.
This adapter still uses node path semantics correctly per platform.
Do not add path policy here.
Policy lives in core `resolveInside` and sandbox checks.
Mechanism lives here.

## Session store rules

`createFileSessionStore` writes checkpoint files.
Writes are atomic replace.
Keep temp file plus rename.
A killed write must not corrupt the prior checkpoint.

Store API is save, load, list, and prune.
List returns checkpoint refs.
Prune keeps the newest N entries.
Hosts decide keep counts.
The server defaults prune keep to 10 at the router.
This adapter just executes the keep value.

Checkpoint version lives in the saved data.
Bump it only with a load migration.
Old files must still load or fail with a clear error.

## Tests to run

```
bun test packages/adapters/codex
bun test packages/adapters/local
bun run check
bun run boundaries
```

Live Codex probes are `bun run verify-auth.ts (removed)` and `bun run verify-turn.ts (removed)`.
They need a real Codex login.
Unit tests must pass with no login and no network.
