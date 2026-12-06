# Headless server

Read [Design](design.md) for the current design decisions.
Read [Headless server runtime](server-runtime.md) for routes and runtime behavior.
Read [Implementation status](../archive/implementation-status.md) for the component matrix.

## Status

The server is implemented in `apps/server`.
Start it with `bun run server`.
The one-shot CLI remains the default entry point for terminal use.

## Why a server exists

OpenCode made its agent loop reachable by processes that are not a TUI.
The morse server does the same work.
The function `createAgent({ deps })` returns `run`, `reset`, `resume`, and `snapshot`.
The method `run(prompt, { onEvent, signal })` emits the `AgentEvent` union.
The server is a second `onEvent` consumer.
It is not a new engine.

## Ports

The host supplies every adapter slot.
Core holds no adapter implementations.

| Slot           | Interface              | Server implementation                                                             |
| -------------- | ---------------------- | --------------------------------------------------------------------------------- |
| `model`        | `ModelProvider`        | Active remote deps. Codex `requestTurn` by default. Connect deps when configured. |
| `credentials`  | `CredentialSource`     | Active remote deps. Codex token source by default. Connect deps when configured.  |
| `models`       | `ModelCatalog`         | Active remote deps. Codex `fetchModels` by default. Connect deps when configured. |
| `fs`           | `FileSystem`           | `nodeFileSystem` from `@morse/adapters-local`                                     |
| `shell`        | `CommandRunner`        | `spawnCommandRunner` from `@morse/adapters-local`                                 |
| `shellKind`    | `ShellKind`            | `resolveShell` from `@morse/adapters-local`                                       |
| `approval`     | `ApprovalGate`         | Caller-supplied callback. Deny by default.                                        |
| `tools`        | `readonly ToolEntry[]` | `CoreRuntime.tools`                                                               |
| `instructions` | `(shell) => string`    | `CoreRuntime.instructions`                                                        |

## Event contract

The server reuses `AgentEvent` unchanged.
The union carries these event types.

- `user_message`
- `run_start`
- `reasoning_delta`
- `assistant_text_delta`
- `assistant_reset`
- `tool_call`
- `tool_result`
- `usage`
- `compaction`
- `checkpoint_failed`
- `run_complete`

The `run_complete` event includes `stopReason`, `usage`, `durationMs`, `model`, and `contextPercent`.
Clients can render results with those fields.
Clients can track jobs with those fields.

## Not yet

The server does not yet provide these features.

- Webhook mapping
- Cloud isolation
- A host lifecycle wrapper outside `createMorseServer`
