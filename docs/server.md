# Headless server

Companion to [design.md](design.md), [implementation-status.md](implementation-status.md), [implementation-evidence.md](implementation-evidence.md), and
[remediation-plan.md](remediation-plan.md).

## Status

This is a plan. No server is committed at HEAD (`2e726ee`). `packages/server/` and
`scripts/smoke-server.ts` are untracked. The one-shot CLI is the committed entry point.

## Why a server exists

OpenCode's server made its agent loop reachable by processes that are not a TUI. morse already has
the same prerequisite shape. `createAgent({ deps })` returns `run`, `reset`, `resume`, and `snapshot`.
`run(prompt, { onEvent, signal })` emits the `AgentEvent` union. The server is a second `onEvent`
consumer, not a new engine.

## Ports

The host supplies every adapter slot. Core holds no adapter implementations.

| Slot           | Interface              | Server implementation                             |
| -------------- | ---------------------- | ------------------------------------------------- |
| `model`        | `ModelProvider`        | `requestTurn` from `@morse/adapters-codex`        |
| `credentials`  | `CredentialSource`     | token source from `@morse/adapters-codex`         |
| `models`       | `ModelCatalog`         | `fetchModels` from `@morse/adapters-codex`        |
| `fs`           | `FileSystem`           | `nodeFileSystem` from `@morse/adapters-local`     |
| `shell`        | `CommandRunner`        | `spawnCommandRunner` from `@morse/adapters-local` |
| `shellKind`    | `ShellKind`            | `resolveShell` from `@morse/adapters-local`       |
| `approval`     | `ApprovalGate`         | caller-supplied callback, deny by default         |
| `tools`        | `readonly ToolEntry[]` | `CoreRuntime.tools`                               |
| `instructions` | `(shell) => string`    | `CoreRuntime.instructions`                        |

## Event contract

The server reuses `AgentEvent` unchanged. That union carries `user_message`, `run_start`,
`reasoning_delta`, `assistant_text_delta`, `tool_call`, `tool_result`, `usage`, `compaction`, and
`run_complete`. `run_complete` includes `stopReason`, `usage`, `durationMs`, `model`, and
`contextPercent`, which is enough for clients to render results and track jobs.

## Not yet

- Durable sessions. The session map is in memory.
- `GET /sessions/:id/events` as a separate subscription.
- Webhook mapping, cloud isolation, and a second provider.
