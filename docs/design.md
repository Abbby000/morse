# morse design

Synthesized from two parallel design candidates, then corrected against live probes on this
machine. This document is the contract for implementation.

## Shape

One deep module. `createAgent(config)` returns an agent that owns the conversation, and
`agent.run(prompt, options)` advances it to completion.

```ts
const agent = createAgent();
const result = await agent.run("fix the failing test in src/parse.test.ts");
result.text; // last assistant message
result.stopReason; // "end_turn" | "turn_limit" | "context_limit"
result.usage; // { inputTokens, outputTokens }
```

Progress is observed on the same call: `run(prompt, { onEvent, signal })`. The CLI is the first
consumer, and core's public surface is exactly what the CLI session needs.

Why this shape won. Ten policy systems sit behind three callable things: OAuth token lifecycle,
model discovery, stream-only SSE folding, wire encoding, the turn loop, four Windows-correct
tools, compaction, event delivery, path handling, and shell selection. The alternatives each moved
two or more of those into the caller's hands.

## Module map

```
packages/core/src/
  index.ts          PUBLIC. createAgent, MorseError, domain types.
  internal/
    agent.ts        the loop; the single owner of history and run state
    provider.ts     Codex request assembly and SSE folding; the only wire-aware file
    sse.ts          pure SSE frame parser, bytes in, frames out
    auth.ts         token source: read, refresh, compare-and-swap write-back
    models.ts       catalog fetch, default pick, slug resolution, budget numbers
    context.ts      usage tracking and compaction policy, pure functions
    platform.ts     the one place that branches on win32
    types.ts        domain types shared by internals
    tools/
      index.ts      TOOLS, the single list; registry and wire payload derive from it
      read.ts edit.ts write.ts bash.ts list.ts
packages/cli/src/
  main.ts           entry: one-shot with a task, REPL otherwise
  repl.ts           session loop, slash commands, interrupt handling
  render.ts         events to terminal, exhaustive switch
```

Core's `exports` map exposes one subpath, so `@morse/core/src/...` does not resolve. Verified on
this machine: `bun check` reports TS2307 and `bun run` refuses to resolve it. The boundary is in
the resolver, not in discipline.

## Measured facts (probed on this machine, 2026-11-15)

| Fact                       | Value                                                                               |
| -------------------------- | ----------------------------------------------------------------------------------- |
| Auth file                  | `%USERPROFILE%\.codex\auth.json`, `auth_mode: chatgpt`                              |
| Token keys                 | `id_token`, `access_token`, `refresh_token`, `account_id`                           |
| Account id                 | `tokens.account_id`, equal to the JWT claim `chatgpt_account_id`                    |
| Token lifetimes            | access 10 days, id_token 1 hour                                                     |
| Inference endpoint         | `POST https://chatgpt.com/backend-api/codex/responses`, stream-only                 |
| Auth headers               | `Authorization: Bearer <access>`, `ChatGPT-Account-ID: <account_id>`                |
| Catalog endpoint           | `GET https://chatgpt.com/backend-api/codex/models?client_version=<v>`               |
| Catalog                    | `gpt-reserve` (1), `gpt-5.6-terra` (2), `gpt-5.6-luna` (3), `codex-auto-review` (4) |
| Context window             | 272000 on every model the plan exposes                                              |
| `auto_compact_token_limit` | **null** on every model                                                             |
| Reasoning levels           | low, medium, high, xhigh, max; terra adds ultra                                     |
| Git Bash                   | `C:\Program Files\Git\bin\bash.exe`, nothing named `bash` on PATH                   |
| PowerShell                 | `powershell.exe` present, `pwsh` absent                                             |

Consequences that are now design rules rather than guesses:

- The compaction budget falls back to `context_window` minus headroom, because
  `auto_compact_token_limit` is null here.
- Reasoning effort is validated against the model's advertised levels. No hardcoded effort enum,
  or the agent would forbid `xhigh`, `max`, and `ultra`.
- Model slugs are never hardcoded. The default is the highest-priority model whose slug is not a
  review specialization, which is `gpt-5.6-luna`. The raw priority order would pick
  `codex-auto-review`, which is a review model. The user's own Codex config runs `gpt-5.6-luna`
  at effort `high`, which is also our default effort.
- The harness supplies its own instructions and ignores the catalog's `base_instructions`. Those
  17730 characters describe Codex's tools and sandbox rules, and this agent has four different
  tools and no sandbox.
- The shell decision is Git Bash first (found at a known path), then `powershell.exe`.
- A reasoning item is emitted at effort `high` and carries `encrypted_content`. A follow-up turn
  was measured to succeed both with and without replaying it, so the continuation payload is
  insurance rather than a hard requirement. It is carried anyway, because it is cheap and the
  other models in the catalog may be stricter.

## Auth policy

Read-only until a refresh actually happens, then a narrow, conditional write.

1. Read `auth.json`. Account id from `tokens.account_id`, falling back to the id_token JWT claim.
2. Use `tokens.access_token` if its `exp` is more than 60 seconds away.
3. Otherwise refresh: `POST https://auth.openai.com/oauth/token` with
   `grant_type=refresh_token`, `client_id=app_EMoamEEZ73f0CkXaXp7hrann`, and the file's
   `refresh_token`. Refreshes are single-flight: concurrent callers await one promise.
4. If the refresh response carries a **new** `refresh_token`, write the tokens object back
   atomically (write to a temp file, then rename), preserving `auth_mode`, `OPENAI_API_KEY`, and
   every other top-level key. Write only if the file still holds the same `refresh_token` we used,
   so a concurrent Codex CLI refresh is never clobbered. If the response carries no new refresh
   token, write nothing.
5. On HTTP 401: drop the cached token, re-read the file, refresh once, retry the request once.

The harness and the Codex CLI share one file. The harness writes only when rotation actually
happens, and only through a compare-and-swap, so the CLI's own login stays valid.

## Wire contract

Request body: `model`, `stream: true` (mandatory, the backend never returns a non-streaming body),
`instructions`, `input` (Responses items derived from history), `tools` (function format),
`tool_choice: "auto"`, `parallel_tool_calls: false`, `reasoning: { effort, summary }`,
`store: false`, `prompt_cache_key` (one per conversation).

The response is SSE. Frames are parsed by `sse.ts` and folded in `provider.ts` into domain events.
Tool arguments are parsed exactly once, at that boundary. A malformed argument becomes an
`argsError` on the call, which is fed back to the model as a failed tool result.

Reasoning items are opaque. The provider keeps the encrypted reasoning payload on the assistant
history item so it can be replayed on the next turn, which the Responses API requires when
`store: false`. Whether the backend actually enforces that replay is an open question, and the
type carries the payload either way.

## History and the atomic tool pair

```ts
type HistoryItem =
  | { role: "user"; text: string }
  | {
      role: "assistant";
      text: string;
      continuation?: readonly OpaqueReasoning[];
    }
  | { kind: "tool_round"; call: ToolCall; result: ToolResult };
```

A tool call and its result are one item, so a half-committed exchange is unrepresentable. A failed
run leaves history valid. Tool failures are data fed back to the model; only auth, network,
provider, and cancel failures throw `MorseError`.

## Tools

Five tools, one file each, one list in `tools/index.ts`. The registry and the request payload are
derived from that list, so the next tool is one file plus one entry.

Each tool's schema comes from a single Zod type, which yields both the JSON schema sent to the
model and the validation applied at the tool boundary. Schema and parser cannot drift.

- `read` returns numbered lines so `edit` has stable anchors. Binary files are refused.
- `edit` applies one or more exact-string replacements to one file. It detects the file's EOL and
  BOM once, matches each edit against the file as it stands after the earlier edits, and restores
  the original on write. If any edit fails, the file is unchanged. Paths are data, never shell
  strings.
- `write` replaces whole files. It preserves an existing file's EOL and BOM and refuses a binary
  target. Use it for new files and large rewrites.
- `bash` spawns the platform shell with an argument array, never `shell: true`, so nothing in a
  command string can be reinterpreted as a flag.
- `list` walks with `lstat` and never descends into symlinks or junctions, so Windows cycles
  cannot trap it.

## Context and compaction

Server-reported input tokens are the truth about history size. Before the first report, tokens
are estimated at 4 characters per token.

The budget is `auto_compact_token_limit` when present, otherwise `context_window` minus headroom.
Over budget, the oldest whole groups are dropped — a group is one user message plus everything
the model did in answer to it — so a `tool_round` is never split. A low-effort, tool-free model
call then turns the dropped groups into a `summary` item (`agent.ts` `summarize`); if that call
fails, the dropped groups are discarded outright. The event that fires reports how many items
were removed.

## CLI

`morse "task"` runs one task. `morse` opens a session. Flags: `--model <substring>`,
`--think <level>` validated against the model's advertised levels, `--models` prints the live
catalog. Slash commands are `/reset` and `/exit`.

First Ctrl+C aborts the active run, which cancels the fetch and kills an in-flight bash child.
A second Ctrl+C within a second exits. Committed history stays valid through an interrupt.

The renderer switches on the event union exhaustively, with a `never` check, so a new event type
is a compile error in the CLI rather than a silently ignored line.

## Verification units

Each unit ends in a real proof, not a proxy.

1. Auth and catalog: read the real file, refresh when stale, list the real catalog.
2. Provider: one live streamed turn against the real endpoint.
3. Tools: real files, real shell, real CRLF file, real junction.
4. Loop: a full turn with a tool call and a tool result, against a recorded fixture.
5. CLI: a real session in a real terminal.
6. End to end: a real task on a real repo, completed by the agent.

## Approvals

Core owns the policy, the CLI owns the human.

- A command runs without asking only when every segment of it is a known read-only command.
  Interpreters and version control tools can execute arbitrary code, so they always ask.
- The command is split on shell operators, respecting quotes, and each segment's command word is
  checked. A leading environment assignment is not the command.
- The bash tool asks through `ToolContext.approve`. A refusal is a tool result, not an exception,
  and the message tells the model not to retry.
- Without an approver configured, anything that is not read-only is denied. The default is safe.

## CLI output

The default interactive path is the Ink TUI (`packages/cli/src/tui/`, chosen in `main.ts` when
stdout and stdin are TTYs and `--classic` or a one-shot task is not given): a fullscreen view
redrawn live as events arrive, a transcript of the run plus a composer box.

On the classic path (`--classic`, a one-shot task, or non-TTY output) the output is a transcript:

The transcript is append-only. Nothing is redrawn and nothing animates, so scrolling back always
shows what really happened.

- One line per tool: a marker, the tool name, and the single argument a person reads. The path for
  `read`, `edit`, and `list`, the file paths for `write`, the command for `bash`.
- One dim summary line under it: a line count for `read`, the message for `edit` and `write`, the
  output and exit code for `bash`, the tree for `list`. Long output is cut at eight lines with a
  count of what was hidden.
- The answer prints as it streams, in plain text.
- A status line closes the run: turns, tokens in and out, and elapsed time.
- Reasoning is hidden unless `--reasoning` is passed, because it is not part of the answer.
- Colors are used only on a terminal, and `NO_COLOR` is respected. Lines are truncated to the
  terminal width.
- The duration is part of the `run_complete` event, so a replayed session shows the timing of the
  original run rather than the replay.

## Hot reload

Bun's own `--hot` was measured and rejected. It re-runs the entrypoint, so a session ends up with
two copies of itself and two readers on one terminal. Hot reload here is an in-process module swap.

- Each agent captures its adapters in `deps` when `createAgent` runs. The model, credentials,
  catalog, filesystem, shell, approval, tools, and instructions are that agent's snapshot.
- An in-flight agent keeps its snapshot for the whole run. A reload never retargets a running agent
  or swaps its credentials mid-turn.
- `--watch` rebuilds a `CoreRuntime` after a change. The CLI creates the next agent from that runtime
  and copies the prior history into it, so a reload takes effect between turns.
- The CLI renderer uses its own session slot for run state and style helpers. A renderer change
  affects later lines without touching what is already on screen.

## Alternatives rejected

- **Event-stream core** (a `run()` generator of domain events). Rejected as the base. It leaks the
  provider seam into public API, pushes model selection and tool assembly to the caller, keeps raw
  JSON arguments in the domain history, and splits ownership of the transcript between core and
  consumer.
- **Provider injection** (`new Agent({ provider })`). Reversed as a standing decision: the
  original rejection said one provider existed by product definition, so the interface was
  speculative and invalid combinations became representable. That premise no longer holds — the
  port is already extractable from the provider-neutral `TurnRequest`/`TurnOutput`
  (`core/src/ports/model.ts`), and `createAgent` accepts it via `Deps.model` (`types.ts:64`,
  `agent.ts:63-65`) — and a real second adapter or an embedded host needs it to exist. The
  reversal is deliberate, not a workaround; the original rationale is kept as history.
- **Functional core with threaded history.** The caller would learn to arrange auth, wiring, and
  compaction, which is the complexity this design hides.
- **Stepper API** (`step()` in a caller-driven loop). Loop policy leaks into every caller.

## Open questions

- Does the backend require replaying reasoning items when `store: false`? One live capture settles
  it. The type carries the payload either way.
- Is `prompt_cache_key` honored per conversation?
- Does the refresh grant rotate the refresh token? Handled both ways, but the write path deserves a
  real test.
- Which catalog entry wins the default? `priority` was not captured in the probe.
