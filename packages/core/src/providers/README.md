# providers

This folder owns the scripted provider for tests.
The scripted provider implements `ModelProvider` from canned turns.
Tests drive the full agent loop with no network and no credentials.

## Start here

| File          | Owns                               |
| ------------- | ---------------------------------- |
| `scripted.ts` | `scriptedProvider`, `ScriptedTurn` |
| `index.ts`    | Public exports                     |

## Rules that matter here

A scripted turn is data.
Latency, refusal, stream failure, and repetition are turn data.
They must not advance the script by mistake.
An unserved script at test end is a failure.
That rule catches tests that expected one more model call.

Use this provider in core tests.
Use fake HTTP servers only when the wire format itself is under test.
The Codex adapter tests use local HTTP for that reason.

Do not add live provider code here.
Live adapters live in `packages/adapters` and `packages/connect`.

## Tests

```
bun test packages/core/src/providers
bun test packages/core/src/agent
bun run check
```
