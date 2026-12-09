# model-adapter

This folder wraps protocol adapters in one `ModelProvider`.
Each protocol format becomes a turn function.
This adapter presents one stable provider to core.
Hosts never see protocol wire types from here.

## Start here

| File         | Owns                                                     |
| ------------ | -------------------------------------------------------- |
| `types.ts`   | `StableProvider`, `StableProviderOptions`, `StableRoute` |
| `adapter.ts` | `createStableProvider`, turn execution and routing       |
| `shadow.ts`  | Shadow routing experiment and its off switch (D-06)      |
| `index.ts`   | Public exports                                           |

## Rules that matter here

Route first, then encode.
The route picks the provider and protocol.
The protocol file encodes the wire body.
This folder owns routing errors and provider fallback only when configured.

Keep `TurnRequest` and `TurnOutput` unchanged at this edge.
Core sees the same shapes as with Codex.
A new provider must fit those shapes here.
Do not widen core types for one wire format.

Credential access goes through `CredentialSource`.
This folder never reads key material from the store directly.

Shadow routing never changes execution.
The candidate selection is recorded, the incumbent route runs.
The off switch stops the candidate from being called at all.

## Tests

```
bun test packages/connect/src/model-adapter
bun run verify-connect
bun run check
```
