# morse design

Two design candidates informed this document.
Live probes on this machine corrected it.
This document records the contract for implementation and the reasons behind it.

## Shape

Core is one deep module.
The function `createAgent({ deps })` returns an agent.
The agent owns the conversation.
The method `agent.run(prompt, options)` advances the conversation to completion.
The host supplies every capability through `deps`.
Core holds no adapter implementations.

```ts
const agent = createAgent({ deps });
const result = await agent.run("fix the failing test in src/parse.test.ts");
result.text; // last assistant message
result.stopReason; // "end_turn" | "turn_limit" | "context_limit" | "token_limit" | "cost_limit" | "failure_limit"
result.usage; // { inputTokens, outputTokens }
```

The same call reports progress through `onEvent`.
It accepts an `AbortSignal` through `signal`.
The CLI is the first consumer.
`Agent` also exposes `snapshot()`.
A host can carry history into a replacement agent with `snapshot()`.

`Deps` has nine required slots.
The required slots are `model`, `credentials`, `models`, `fs`, `shell`, `shellKind`, `approval`, `tools`, and `instructions`.
The adapters from `@morse/adapters-codex` supply `model`, `credentials`, and `models`.
The adapters from `@morse/adapters-local` supply `fs`, `shell`, and `shellKind`.
The host supplies `approval`.
A `CoreRuntime` supplies `tools` and `instructions`.
Hosts may also supply optional `capabilities`, `sandbox`, `worldModel`, and `sessionStore`.

Ten policy areas sit behind one agent object.
The areas are OAuth token lifecycle, model discovery, SSE folding, wire encoding, the turn loop, six tools, compaction, event delivery, path handling, and shell selection.
The tools must run correctly on Windows.
Each alternative design moved two or more of those areas into the caller.
That split is why this shape won.

## Where code lives

Read [Module map](module-map.md) for package ownership.
Read [Generated module map](../generated/generated-modules.md) for the current directory list.
The generator writes that list from `modules.json`.
This document does not carry a second module map.
A second map goes stale.

The `exports` map in `packages/core/package.json` lists each public subpath.
An import through an unlisted subpath does not resolve.
The boundary sits in the resolver.

## Measured facts from the 2026-11-15 probe

A probe on this Windows machine measured the facts in this table on 2026-11-15.
Catalog entries and token lifetimes can change.
Treat the table as a dated snapshot.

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

The probe led to these design rules.

- The compaction budget falls back to `context_window` minus headroom. The field `auto_compact_token_limit` was null on every model in the probe.
- Reasoning effort validates against the model advertised levels. A hardcoded effort list would forbid `xhigh`, `max`, and `ultra`.
- Model slugs are never hardcoded. The default is the highest-priority model whose slug is not a review specialization. The probe default was `gpt-5.6-luna`. The raw priority order would pick `codex-auto-review`. That model is a review model. The user Codex config runs `gpt-5.6-luna` at effort `high`. That effort is also the default in morse.
- The harness supplies its own instructions. It ignores the catalog `base_instructions`. Those 17730 characters describe Codex tools and sandbox rules. This agent has six different tools and no sandbox.
- The shell search checks Git Bash at a known path first. It checks `powershell.exe` next.
- A reasoning item is emitted at effort `high`. It carries `encrypted_content`. A follow-up turn succeeded with and without replay of that item in the probe. The payload is insurance, not a hard requirement in that test. morse carries it anyway. The cost is low. Other models in the catalog may be stricter.

## Auth policy

Read the auth file until a refresh actually happens.
Then write back through a narrow conditional write.

1. Read `auth.json`. Take the account id from `tokens.account_id`. Fall back to the id_token JWT claim.
2. Use `tokens.access_token` if its `exp` is more than 60 seconds away.
3. Otherwise refresh with `POST https://auth.openai.com/oauth/token`. Send `grant_type=refresh_token`, `client_id=app_EMoamEEZ73f0CkXaXp7hrann`, and the file `refresh_token`. Refreshes are single-flight. Concurrent callers await one promise.
4. Write back only in this case. The refresh response carries a new `refresh_token`. Write the tokens object to a temp file. Rename the temp file into place. Preserve `auth_mode`, `OPENAI_API_KEY`, and every other top-level key. Write only if the file still holds the same `refresh_token` used for the refresh. A concurrent Codex CLI refresh is then safe. If the response carries no new refresh token, write nothing.
5. On HTTP 401, drop the cached token. Re-read the file. Refresh once. Retry the request once.

The harness and the Codex CLI share one file.
The harness writes only when rotation happens.
It writes only through a compare-and-swap.
The CLI login stays valid.

## Wire contract

The request body carries these fields.
The fields are `model`, `stream: true`, `instructions`, `input`, `tools`, `tool_choice: "auto"`, `parallel_tool_calls: false`, `reasoning: { effort, summary }`, `store: false`, and `prompt_cache_key`.
The backend never returns a non-streaming body.
Streaming is mandatory.
The `input` field holds Responses items derived from history.
The `prompt_cache_key` is one per conversation.

The response is SSE.
The file `packages/adapters/codex/src/sse.ts` parses frames.
The file `provider.ts` in the same package folds frames into domain events.
Tool arguments are parsed exactly once at that boundary.
A malformed argument becomes an `argsError` on the call.
The agent feeds that error back to the model as a failed tool result.

Reasoning items are opaque.
The Codex adapter keeps the encrypted reasoning payload on the assistant history item.
It replays the payload on the next turn.
The Responses API requires that replay when `store: false`.
Whether the backend enforces the replay is still open.
The type carries the payload either way.

## History and the atomic tool pair

```ts
type HistoryItem =
  | { role: "user"; text: string }
  | {
      role: "assistant";
      text: string;
      continuation?: readonly OpaqueReasoning[];
    }
  | { role: "summary"; text: string }
  | { kind: "tool_round"; call: ToolCall; result: ToolResult };
```

A tool call and its result are one item.
A half-committed exchange cannot be represented.
A failed run leaves history valid.
Tool failures are data for the model.
Only auth, network, provider, and cancel failures throw `MorseError`.

## Tools

Six tools live in `packages/core/src/tools`.
Each tool has one file.
One list in `tools/index.ts` holds all six tools.
The registry and the request payload derive from that list.
A new tool needs one file and one list entry.
The file tools resolve every path through `paths.ts`.
That file rejects a path outside `cwd` after lexical and realpath checks.
Broken links and links that resolve outside `cwd` are refused.
A junction that resolves inside `cwd` is allowed.
`list` shows links without following them.

Each tool schema comes from one Zod type.
That type yields the JSON schema for the model.
The same type validates arguments at the tool boundary.
Schema and parser cannot drift.

- `read` returns numbered lines. `edit` uses those numbers as stable anchors. Binary files are refused.
- `edit` applies one or more exact-string replacements to one file. It detects EOL and BOM once. It matches each edit against the file after earlier edits. It restores the original on write. If any edit fails, the file is unchanged. Paths are data. Paths are never shell strings.
- `write` replaces whole files. It preserves EOL and BOM of an existing file. It refuses a binary target. Use it for new files and large rewrites.
- `search` finds literal text or file names in the workspace. Mode `content` searches a literal pattern. Mode `files` matches a glob over file names. Binary files and hidden entries are skipped by default.
- `bash` spawns the platform shell with an argument array. It never uses `shell: true`. Nothing in a command string can be reinterpreted as a flag.
- `list` walks with `lstat`. It never descends into symlinks or junctions. Windows cycles cannot trap it.

## Context and compaction

Server-reported input tokens state the true history size.
Before the first report, the agent estimates tokens at 4 characters per token.

The budget is `auto_compact_token_limit` when present.
Otherwise the budget is `context_window` minus headroom.
Over budget, the agent drops the oldest whole groups.
A group is one user message plus everything the model did in answer to it.
A `tool_round` is never split.
A low-effort model call with no tools then turns the dropped groups into a `summary` item.
The function is `summarize` in the agent module.
If that call fails, the agent discards the dropped groups.
The compaction event reports how many items were removed.

## CLI

`morse "task"` runs one task.
`morse` without a task opens a session.
The main flags are `--model <substring>` and `--think <level>`.
`--think` validates against the model advertised levels.
Other main flags are `--models`, `--theme <mode>`, `--watch`, and `--classic`.
Read the README flag table for the full list.

Classic slash commands are `/reset`, `/resume <file>`, `/help`, and `/exit`.
The TUI adds `/status`, `/theme`, `/models`, `/variants`, `/connect`, `/keys`, `/compact`, and `/resume`.
A leading `/` opens a command dropdown above the status bar in the TUI.
The dropdown hides the repeated slash draft row.
It filters by the typed prefix.
Arrow keys move the selection.
Tab inserts the selection.
Escape closes the dropdown.
Enter runs a leaf command.
Enter also opens choices for `/status`, `/theme`, `/models`, and `/variants`.
`/theme auto` resolves from the terminal background by color value.
A light terminal uses the light palette.
The light palette paints its background with white ash, `#f4f3ef`.
The color applies across Ink, CSS, and raw 256-color output.
`/models` selects a host catalog model.
`/variants` selects a model and one advertised thinking level.
Successful slash mutations change state.
They do not write a chat line.
Both renderers answer a leading `/` with no matching command.
They show an unknown command line.
They do not send the line to the model.

The first Ctrl+C aborts the active run.
The abort cancels the fetch.
It kills an in-flight bash child.
A second Ctrl+C within a second exits.
Committed history stays valid through an interrupt.

The renderer switches on the event union exhaustively.
It uses a `never` check.
A new event type is a compile error in the CLI.
The CLI cannot silently ignore a new event type.

## Verification

Each unit ends in a real proof.
A proxy proof does not count.

1. Auth and catalog. Read the real file. Refresh when stale. List the real catalog.
2. Provider. Run one live streamed turn against the real endpoint.
3. Tools. Use real files, a real shell, a real CRLF file, and a real junction.
4. Loop. Run a full turn with a tool call and a tool result against a recorded fixture.
5. CLI. Run a real session in a real terminal.
6. End to end. Have the agent complete a real task on a real repository.

## Approvals

Core owns the policy.
The host owns the human interaction.

- A command runs without asking only when every segment is a known read-only command. Interpreters and version control tools can execute arbitrary code. They always ask.
- The agent splits the command on shell operators. The split respects quotes. Each segment command word is checked. A leading environment assignment is not the command.
- The bash tool asks through `ToolContext.approve`. A refusal is a tool result. A refusal is not an exception. The message tells the model not to retry.
- Without an approver, anything that is not read-only is denied. The default is safe.

## Terminal output

The default interactive path is the Ink-based TUI in `apps/cli/src/tui/`.
`main.ts` chooses that path when stdout and stdin are TTYs.
Neither `--classic` nor a one-shot task may be present.
The TUI redraws a fullscreen view as events arrive.
The view holds a transcript of the run and a composer box.
Theme tokens, glyphs, and formatting helpers come from `@morse/ui`.

The classic path covers `--classic`, a one-shot task, and non-TTY output.
The classic output is a transcript.
Nothing is redrawn.
Nothing animates.
Scrolling back shows what happened.

- Each tool gets one line with a marker, the tool name, and one argument. `read`, `edit`, and `list` show a path. `write` shows file paths. `bash` shows the command. `search` shows the search path.
- A dim summary line sits under the tool line. `read` shows a line count. `edit` and `write` show the message. `bash` shows output and exit code. `list` shows the tree. Long output is cut at eight lines. The line states how many lines were hidden.
- The answer prints as it streams, in plain text.
- A status line closes the run. It shows turns, tokens in and out, and elapsed time.
- Reasoning is hidden unless `--reasoning` is passed. Reasoning is not part of the answer.
- Colors appear only on a terminal. `NO_COLOR` is respected. Lines are truncated to the terminal width.
- The duration is part of the `run_complete` event. A replayed session shows the timing of the original run. It does not show the replay timing.

## Headless server

The server in `apps/server` exposes the agent loop over HTTP and SSE.
It builds one agent per session from injected deps.
Read [Headless server](server.md) for routes and open work.
Read [Headless server runtime](server-runtime.md) for the runtime contract.

## Hot reload

Bun `--hot` was measured and rejected.
It re-runs the entrypoint.
A session then has two copies of itself.
It has two readers on one terminal.
Hot reload in morse is an in-process module swap.
The old core `hot` module is gone.
`CoreRuntime` is the reload target.

- Each agent captures its `deps` when `createAgent` runs. The model, credentials, catalog, filesystem, shell, approval, tools, and instructions are that agent snapshot.
- An in-flight agent keeps its snapshot for the whole run. A reload never retargets a running agent. A reload never swaps its credentials mid-turn.
- `createCoreRuntime` builds the runtime. `startCoreRuntimeReload` watches the core sources. `reloadCoreRuntime` swaps a changed tool or the instruction builder into that runtime. All three functions are exported from `@morse/core`.
- `createReloadableAgent` in `apps/cli/src/agents.ts` builds each agent from a fresh set of deps. On reload it calls `Agent.snapshot()` on the current agent. It builds the replacement agent. It calls `resume()` with that history. The swap waits until no run is active. A reload takes effect between turns.
- `startCliHotReload` in `apps/cli/src/hot.ts` swaps the renderer and style modules. Run state stays in the session module. A renderer change affects later lines. It does not touch lines already on screen.

## Design decisions

**Domain events, not a generator.** `run()` reports progress through `onEvent`. It returns a `RunResult`. A generator of domain events would leak the provider seam into the public API. It would push model selection and tool assembly to the caller. It would split ownership of the transcript between core and consumer.

**Ports, not concrete adapters.** Core depends on the interfaces in `packages/core/src/ports/`. `TurnRequest` and `TurnOutput` are provider neutral. Core never assembles a Codex request. The host injects implementations through `Deps`. `@morse/adapters-codex` is the only provider adapter today. A second provider or an embedded host implements the same ports.

**Deep module, not a stepper.** Callers cannot drive the loop one turn at a time. A `step()` API would push loop policy into every caller.

**Owned history, not threaded history.** The caller would otherwise arrange auth, wiring, and compaction itself. That complexity is what this design hides.

## Open questions

- Does the backend require replay of reasoning items when `store: false`? One live capture settles it. The type carries the payload either way.
- Is `prompt_cache_key` honored per conversation?
- Does the refresh grant rotate the refresh token? The code handles both cases. The write path deserves a real test.
- Which catalog entry wins the default? The probe did not capture `priority`.
