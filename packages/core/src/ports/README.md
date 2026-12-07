# ports

This folder defines the host ports.
A port is an interface core calls.
Hosts and adapters implement the interfaces.
Core imports these types only.
Core never imports an adapter implementation.

## Start here

| File             | Interface or type                                            |
| ---------------- | ------------------------------------------------------------ |
| `model.ts`       | `ModelProvider`, `ModelCatalog`, `TurnRequest`, `TurnOutput` |
| `credentials.ts` | `CredentialSource`, `Credential`, routing types              |
| `fs.ts`          | `FileSystem`, `FileStat`                                     |
| `runner.ts`      | `CommandRunner`, `ShellKind`                                 |
| `approval.ts`    | `ApprovalGate`                                               |
| `session.ts`     | `SessionStore`, `SessionCheckpoint`, `SessionCheckpointRef`  |
| `index.ts`       | Re-exports every port type                                   |

## Rules that matter here

Keep port types provider neutral.
`TurnRequest` carries history, model slug, effort, tools, instructions, cache key, bearer token, account id, signal, and delta callback.
It carries no Codex wire fields.
Wire fields stay in the adapter package.

Add a new optional capability as a new optional `Deps` field first.
Do not make an existing required field optional without a migration plan.
Hosts that lack a capability return an unavailable tool result.
They do not throw at import time.

`ModelProvider.streamTurn` is the one model call.
`ModelCatalog.list` is the one catalog call.
Tests use the scripted provider in `../providers` instead of the network.

## Tests

Port types have tests through callers.
Run the agent and tools tests after a port change.

```
bun test packages/core/src/agent packages/core/src/tools
bun run check
bun run boundaries
```
