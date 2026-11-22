# Headless server design

Companion to [design.md](design.md), [implementation-status.md](implementation-status.md), and
[remediation-plan.md](remediation-plan.md). This document sketches the server for the morse agent and
is **planned, not implemented**.

## Why a server exists

The OpenCode server did one job for OpenCode: it stopped the agent from being a TUI-only program and
made the loop reachable by other processes. Clients became HTTP/SSE consumers instead of terminal
consumers.

morse already has the prerequisite shape: `createAgent(config)` returning `{ run, reset, resume }` with
an `AgentEvent` union emitted through `run(prompt, { onEvent, signal })`. The CLI renderer is already
just one `onEvent` consumer. A server is therefore a second consumer, not a new engine.

## What the server does

| Responsibility       | Detail                                                                                                   |
| -------------------- | -------------------------------------------------------------------------------------------------------- |
| Run execution        | Map an HTTP/webhook request onto `agent.run(task, { onEvent, signal })` and stream the resulting events. |
| Session lifecycle    | Create, list, continue, delete conversations. Requires durable state (see below).                        |
| Event stream         | SSE (first) or fetch-compatible streaming; one subscription per session.                                 |
| Human approval       | Own the approver when no human is at a terminal. Core keeps the policy; the host supplies the human.     |
| Model / auth surface | Thin endpoints over the existing catalog (`listModels`, `resolveModel`) and credential source.           |

### Proposed surface (first cut)

```
POST   /sessions                    create session  { cwd, model?, reasoning?, extraInstructions? }
POST   /sessions/:id/runs           run task, stream events over SSE
GET    /sessions/:id                session state / transcript summary
GET    /sessions/:id/events        SSE stream of AgentEvents for that session
DELETE /sessions/:id                delete session
GET    /models                      list catalog
GET    /health
```

Notes:

- The run endpoint is a streaming endpoint: the response body is the SSE encoding of `AgentEvent`s.
  Errors become terminal events or non-2xx responses at the transport layer, never thrown into the
  agent loop improperly (the loop already converts auth/network/provider/cancel failures to
  `MorseError` kinds).
- One agent instance per session. Long-running single-agent-per-process semantics must come from
  instance-scoped state, not the module-level `hot` singleton.

## Event contract

Reuse the existing `AgentEvent` union unchanged. The server should not invent a parallel event model:

- `user_message`, `run_start`, `reasoning_delta`, `assistant_text_delta`, `tool_call`, `tool_result`,
  `usage`, `compaction`, `run_complete`.

`run_complete` already carries `stopReason`, `usage`, `durationMs`, `model`, and `contextPercent`, which
is enough for clients to render results and for background-job tracking. A server that later needs
task/checkpoint semantics should build on this event, not fork it.

## What is missing before this can be built safely

From the audit and remediation plan; none of these block the _design_, all block the _ship_:

1. **P0 security.** No path containment on file tools, and the approval parser still auto-allows
   `sed -i`, `awk > file`, `env rm` variants. Network-exposed bash is unacceptable before these land.
2. **P0 stop reasons.** `turn_limit` and `context_limit` return empty text. A headless API must return
   text plus the explicit stop reason.
3. **P1/P2 ports.** `Deps` already accepts `model`, `credentials`, `models`, `fs`, `shell`, `approval`,
   `shellKind`, `tools`, and `instructions`. There is no `SessionStore` port yet and the `hot` singleton is
   module-level, so per-session agent instances are not yet expressible.
4. **P2 checkpoints.** In-memory history plus lossy resume is fine for a one-shot CLI, not for a server
   that may be restarted.

## Non-goals for the first cut

- Cloud execution / container isolation. The execution location stays the injected `fs` / `shell`
  adapters; a cloud host is a composition later.
- Provider independence. The first server is Codex-backed through the existing provider port, like the
  rest of the agent.
- Webhooks. SSE first; webhook mapping comes after the event stream is proven.

## Open questions

- Session identity and portability: what survives a server restart, including history items, tracker state,
  remembered approvals, model choice?
- Checkpoints for long-running tasks, versus expecting each run to finish inside one `run()` call.
- How a server authenticates its own callers (API key / token) and how credentials move in/out.
- Whether clients want a single run endpoint or a message-based session endpoint.

## Verification path

1. `bun run check` and `bun run test` with a fake Codex server driving full runs through the HTTP layer.
2. One real run through the server (`morse serve` or the headless entry) on an actual repository.
3. Approval behaviour over the wire: read-only commands auto-allow, mutating commands ask or deny, denial
   never spawns.
