# Architecture audit: morse agent harness

Audit date: 2026-11-18.
Scope: the on-disk working tree at `C:\Users\martian_\Documents\morse_code`, including uncommitted and untracked files. No source files were changed during the audit; only the two documents in `docs/` were added.

> The working tree is dirty. `git status` shows modified files in both packages and untracked files including the entire Ink TUI (`apps/cli/src/tui/`), `doctor.ts`, `markdown.ts`, `resume.ts`, and three core test files. Everything below describes the current on-disk state, not `HEAD`. Where a component exists only as an untracked file, this is called out explicitly.

The full status matrix is in [implementation-status.md](implementation-status.md). Detailed component evidence, test coverage, and the script inventory are in [implementation-evidence.md](implementation-evidence.md).

Current state at the 2026-11-22 update. At commit `6a732c2`, the CLI and server lived under `apps/`. The headless server was committed by then. Generated boundary and status gates were active. The tables below are the original audit snapshots. Use [implementation-status.md](implementation-status.md) for current status.

## Post-audit changes, 2026-11-22 (historical)

This section records work that landed after the 2026-11-18 audit. It is historical. Sections 1 through 12 below are also the 2026-11-18 snapshot. The `2e726ee` and `6a732c2` commits named here are no longer HEAD. Use [implementation-status.md](implementation-status.md) and [generated-status.md](generated-status.md) for current state.

The changes landed in six commits. `77839d0` hardened the loop and added capability ports. `bf075ed` moved shared presentation helpers into `packages/ui` and rewired the Ink TUI. `e676821` extracted the Codex and local adapters. `e5e3b1b` injected agent dependencies and added CI gates. `a617ef4` reset the TUI history index when toggling reasoning or exiting. `2e726ee` added status commands to the TUI welcome hint.

| Audit finding                                                                  | Status at HEAD                                                                                                                                                                                                                                                                               | Evidence                                                                                                                                      |
| ------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| Core imports machine-specific modules and owns its dependencies                | Partly fixed. File tools use `FileSystem`, and bash uses `CommandRunner`. Core still uses `node:path` and `node:fs/promises` in `tools/paths.ts` and `node:fs` watch in `runtime.ts`.                                                                                                        | `packages/core/src/ports/`, `packages/core/src/internal/tools/paths.ts`, `packages/core/src/internal/runtime.ts`                              |
| Provider abstraction absent and rejected in the design                         | Fixed. `Deps.model` carries a `ModelProvider`, and `Deps.models` carries a `ModelCatalog`. Only Codex ships. `design.md` records the deliberate reversal.                                                                                                                                    | `packages/core/src/ports/model.ts`, `packages/adapters/codex/`, `docs/design.md`                                                              |
| No capability interfaces or availability reporting                             | Mostly fixed. Ports exist for model, credentials, filesystem, shell, approval, and session storage. Tool results can carry a named unavailable capability. Agent, CLI, and server now wire checkpoint save/load; lossless opaque-reasoning resume and full checkpoint lifecycle remain open. | `packages/core/src/ports/`, `packages/core/src/internal/types.ts`, `packages/adapters/local/src/session-store.ts`, `apps/server/src/index.ts` |
| `hot` is a mutable module singleton shared by every agent                      | Fixed. Core's `hot.ts` is deleted. `CoreRuntime` owns tools and instructions. `createReloadableAgent` builds the next agent and copies history through `Agent.snapshot()` and `resume()`.                                                                                                    | `packages/core/src/internal/runtime.ts`, `apps/cli/src/agents.ts`, `packages/core/src/internal/agent.ts`                                      |
| No path containment                                                            | Fixed. `resolveInside` rejects absolute paths, `..` escapes, broken links out of cwd, and links that resolve out of cwd.                                                                                                                                                                     | `packages/core/src/internal/tools/paths.ts`, `tools.test.ts`                                                                                  |
| Approval can be bypassed by shell syntax                                       | Fixed in core policy. The parser denies by default and handles redirects, substitutions, wrappers, chained operators, and mutating flags. The TUI still remembers exact command strings, so the three approval memories are not fully consolidated.                                          | `packages/core/src/internal/approval.ts`, `approval.test.ts`, `apps/cli/src/tui/shell.tsx`                                                    |
| `turn_limit` and `context_limit` return empty text                             | Fixed. `lastAssistantText()` supplies text, and both renderers show the stop reason.                                                                                                                                                                                                         | `packages/core/src/internal/agent.ts`, `apps/cli/src/render.ts`, `tui/components/transcript.tsx`                                              |
| Type escape hatches around TUI options and tool slots                          | Partly fixed. `as any` remains around `startTui` and the TUI approval fallback in `main.ts`. Core tool slots now use `ToolEntry[]`.                                                                                                                                                          | `apps/cli/src/main.ts`, `packages/core/src/internal/runtime.ts`                                                                               |
| Summarising compaction is uncommitted                                          | Closed. It is committed and present at HEAD.                                                                                                                                                                                                                                                 | `packages/core/src/internal/agent.ts`                                                                                                         |
| TUI is untracked and has no tests                                              | Closed. The TUI, its state reducer test, glyph test, and `packages/ui` are committed. An edit to `shell.tsx` is uncommitted at this update.                                                                                                                                                  | `apps/cli/src/tui/`, `packages/ui/src/`                                                                                                       |
| No CI workflow                                                                 | Fixed. Push and pull request run check, test, boundaries, and duplication. Lefthook adds the same two checks locally.                                                                                                                                                                        | `.github/workflows/ci.yml`, `lefthook.yml`                                                                                                    |
| Test gaps in models, runtime, and agent composition                            | Partly fixed. Tests exist for model selection, runtime reload, error kinds, dependency composition, and shared UI helpers. No tests cover `main.ts`, `doctor.ts`, or `tui/shell.tsx`.                                                                                                        | `model-selection.test.ts`, `runtime.test.ts`, `errors.test.ts`, `agents.test.ts`, `packages/ui/src/*.test.ts`                                 |
| Headless API absent                                                            | Unchanged at HEAD. `docs/server.md` is still a plan, and `apps/server/` is untracked.                                                                                                                                                                                                        | `docs/server.md`, git status                                                                                                                  |
| No durable sessions, second provider, credential transfer, or task checkpoints | Unchanged at HEAD. These remain the open items in the ordered plan.                                                                                                                                                                                                                          | [remediation-plan.md](remediation-plan.md)                                                                                                    |

---

## 1. Executive summary

morse is a small, focused, working coding-agent harness. It has one real agent loop, four real filesystem/shell tools, one real model backend (the Codex Responses API over a ChatGPT OAuth login), a real CLI, and a broad test suite built around local HTTP fixtures. It is a credible vertical slice: a user can type a task and get file edits, test runs, and an answer.

It is **not yet a universal agent engine**. The core exists as a single deep module (`createAgent`), which is a good base, but it imports `node:fs`, `node:child_process`, `node:os`, and a Windows-specific `platform.ts` directly. Model access is hardcoded to one provider, and `docs/design.md` explicitly rejects provider injection as a design choice. There are no capability interfaces, no task/checkpoint store, no scheduling, no browser, no API server, and no embedded SDK lifecycle. Portability is limited to rebuilding conversation history from a JSONL event recording; credentials and configuration are not transferable.

Maturity by area:

- **Production-ready in shape:** agent loop, tool registry, tool implementations, model request/SSE folding, OAuth token lifecycle, classic renderer.
- **Working but recent and uncommitted:** summarising compaction, `/resume`, approval patterns, doctor diagnostics, Ink TUI.
- **Partial:** session recovery (lossy), provider abstraction (absent), configuration, permissions.
- **Absent:** multi-provider, capabilities, cloud/headless/embedded runtimes, scheduling, isolation.

The safest path is not a rewrite. Keep `packages/core`, keep the CLI, and introduce a small set of capability ports at the existing seams. The current public API (`createAgent`, `run`, `reset`, `resume`, `onEvent`) is already close to the right shape for an embedded SDK; the work is to make its dependencies injectable rather than to replace it.

## 2. Current technology stack

| Concern         | Actual choice                                                                                              | Evidence                                                        |
| --------------- | ---------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| Runtime         | Bun 1.4+ (`bun test`, `bun build --compile`, `Bun.file`, `Bun.serve` in tests)                             | `package.json:9-14`, `apps/cli/src/doctor.ts:435`, test files   |
| Language        | TypeScript, strict, ESM, `moduleResolution: bundler`, `verbatimModuleSyntax`                               | `tsconfig.json`                                                 |
| Build           | Single compiled exe via `bun build --compile apps/cli/src/main.ts --outfile dist/morse.exe`                | `package.json:13`                                               |
| Package manager | Bun workspaces, `packages/*`                                                                               | `package.json:5-7`, `bun.lock`                                  |
| Packages        | `@morse/core` (exports only `.` → `src/index.ts`), `@morse/cli` (bin `morse`)                              | `packages/core/package.json`, `apps/cli/package.json`           |
| Validation      | Zod 4 (`z.strictObject`, `z.toJSONSchema`)                                                                 | `packages/core/src/internal/tools/*.ts`, `tools/index.ts:73-77` |
| Model backend   | Codex Responses API, `POST {base}/responses`, stream-only SSE                                              | `provider.ts:43-140`, `platform.ts:49`                          |
| Auth            | ChatGPT OAuth tokens from `~/.codex/auth.json`, refresh via `auth.openai.com/oauth/token`                  | `auth.ts`, `platform.ts:43-45`                                  |
| Model catalog   | `GET {base}/models?client_version=…`, live per account                                                     | `models.ts:29-77`                                               |
| UI              | Append-only ANSI renderer (`render.ts`/`format.ts`) and an untracked Ink/React TUI (`tui/ink-app.tsx`)     | `main.ts:140-177`                                               |
| Persistence     | JSONL event recording (`--record`, `--replay`, `/resume`) and the shared Codex auth file                   | `record.ts`, `resume.ts`, `auth.ts`                             |
| Dev tooling     | `bun check`, `bun fmt`, `bun test`, `jscpd`, `lefthook` pre-commit (types, tests, format, 50 KB size gate) | `package.json:8-21`, `lefthook.yml`                             |
| CI              | No CI workflow file found in the repository                                                                | directory listing                                               |

There is no database, ORM, HTTP server, scheduler, browser driver, dotenv/config loader, sandbox, or container runtime in production code. `Bun.serve` appears only in tests as a fake Codex endpoint.

## 3. Existing architecture

```
packages/
  core/src/
    index.ts                  Public barrel: createAgent, MorseError, listModels,
                              startHotReload, domain types
    internal/
      agent.ts                Agent loop, history owner, compaction and tool dispatch
      provider.ts             Codex request assembly, SSE folding, wire encoding
      sse.ts                  Pure SSE frame parser
      auth.ts                 Token source: read, refresh, single-flight, CAS write-back
      models.ts               Catalog fetch, default selection, context budget
      context.ts              Usage tracking, grouping, compaction plan, digest
      platform.ts             Shell resolution and OS/endpoint constants (Windows-specific)
      instructions.ts         System prompt; states "Nothing is sandboxed"
      approval.ts             Read-only command allowlist and command segmentation
      errors.ts               MorseError with kinds auth/network/provider/cancelled
      hot.ts                  Module-level mutable slots for dev hot reload
      types.ts                Branded paths/account ids, history and event unions, Tool
      tools/
        index.ts              TOOLS list, registry, Zod-validated dispatch
        read.ts edit.ts bash.ts list.ts
  cli/src/
    main.ts                   Arg parsing, mode selection, agent construction
    repl.ts                   Classic session loop, slash commands, SIGINT handling
    render.ts / format.ts     Event → append-only terminal transcript
    session.ts / hot.ts       Stable state slots and renderer hot swap
    approve.ts                Human approval prompts and session pattern memory
    record.ts / resume.ts     JSONL recording, replay, and history reconstruction
    doctor.ts                 Environment diagnostics (untracked, not wired to CLI)
    markdown.ts               Stub stream type (untracked, unused)
    tui/app.ts, ink-app.tsx, types.ts   Ink/React interactive TUI (untracked)
scripts/
  verify-*.ts                 Manual live probes against the real account
  check-size.ts, check-font.ts             Pre-commit / font gates
docs/design.md                Design contract; partly stale against current code
```

Responsibility split today: **core owns policy and state, CLI owns the human interface**. `ToolContext.approve` is supplied by the caller; core decides _whether_ to ask, the caller decides _what the human sees_. `apps/cli/package.json` depends on `@morse/core` only, and core's `exports` map has a single subpath, so the boundary is enforced by the resolver rather than by convention (`docs/design.md:50-52`).

## 4. Agent execution lifecycle

A user request follows this path in the current code:

1. **Entry.** `apps/cli/src/main.ts` calls `parseArgs(process.argv.slice(2))`. `--replay` and `--models` short-circuit before an agent exists (`main.ts:101-114`). Otherwise `createAgent({ model, reasoning, approve })` is called (`main.ts:161-165` or `184-188`).
2. **Mode selection.** If interactive TTY and no `--classic`/task, the untracked TUI path runs (`main.ts:140-176`, `startTui`). One-shot tasks and classic sessions call `agent.run(task, …)` (`main.ts:198`) or `repl(agent, reader, recorder)` (`main.ts:205`).
3. **Agent construction.** `createAgent` in `agent.ts:45-298` captures `cwd = config.cwd ?? process.cwd()`, resolves the shell once via `resolveShell()` (`platform.ts:20-28`), sets `maxTurns = 200`, and defaults `approve` to a function that denies everything (`agent.ts:46-49`). State is per instance: `history`, `tokens`, `model`, `instructions`, `cacheKey`, `tracker`, `running`.
4. **Preparation.** On the first `run`, `ensureReady()` (`agent.ts:74-90`) creates a `TokenSource` for the Codex auth file, fetches the live catalog through `hot.fetchModels`, resolves the model via `resolveModel`, and builds instructions from `hot.instructions(shell)` plus optional `extraInstructions`.
5. **Turn preparation.** `run()` pushes a user `HistoryItem`, emits `user_message` and `run_start`, then loops up to `maxTurns` (`agent.ts:195-270`). Before each turn it compares context size (`max(tracker.lastInputTokens(), estimateTokens(history))`) with `contextBudget(model)`.
6. **Compaction.** Over budget, `planCompaction` (`context.ts:67-86`) splits history into "one user message plus everything done in answer" groups and keeps the newest whole groups. `summarize()` (`agent.ts:159-192`) makes a second, low-effort model call with no tools to turn the dropped groups into a `role: "summary"` item. If that call fails, the code falls back to plain truncation. A `compaction` event reports how many items were removed.
7. **Model call.** `turn()` (`agent.ts:119-135`) gets `{ bearer, account }` from the token source and calls `hot.requestTurn` via `requestOnce` (`agent.ts:92-117`). A `MorseError` of kind `auth` invalidates the cached token and retries exactly once. The request carries history, model slug, effort (`config.reasoning?.effort ?? "high"`), tool schemas from `currentSchemas()`, instructions, and `prompt_cache_key`.
8. **Wire and stream.** `requestTurn` (`provider.ts:43-140`) POSTs to `{baseUrl ?? CODEX_BASE_URL}/responses` with `stream: true`, `tool_choice: "auto"`, `parallel_tool_calls: false`, `store: false`. `parseSse` (`sse.ts`) yields frames; the switch in `provider.ts:103-137` folds text deltas, reasoning-summary deltas, `function_call` items, opaque reasoning items, `response.completed` usage, and `response.failed` errors into `TurnOutput`. Tool arguments are JSON-parsed once, here; bad JSON becomes a `ToolCall` with `argsError`.
9. **History update.** `run()` accumulates usage, records it in the context tracker, emits `usage`, and appends an assistant item (carrying `continuation` opaque reasoning when present). If there are no tool calls it emits `run_complete` with `end_turn` and returns the text.
10. **Tool execution.** For each call, `run()` emits `tool_call` with a preview, calls `dispatch()` (`agent.ts:144-153`), emits `tool_result`, and appends one atomic `{ kind: "tool_round", call, result }` item. `dispatch` routes through `runToolIn(hot.tools, …)` (`tools/index.ts:84-111`), which parses arguments with the tool's Zod schema, turns validation errors into results, and rethrows cancellation.
11. **Tool behaviour.** `bash` (`tools/bash.ts`) calls `needsApproval` (`approval.ts:109-118`), awaits `ctx.approve` when required, then spawns the shell with an argument array and no `shell: true`; abort kills the child. `read`, `edit`, and `list` use `node:fs/promises` and `node:path` directly relative to `ctx.cwd`.
12. **Result to user.** Classic mode: `onEvent` → `session.render` → the exhaustive switch in `render.ts:14-54` writes an append-only transcript; `--record` also writes each event as JSONL. TUI mode: `onEvent` → `reduce()` in `tui/ink-app.tsx:420-560`, which folds events into React state rendered through Ink's `Static`. One-shot runs set `process.exitCode = 0` only for `end_turn`.
13. **Recovery surfaces.** `--replay` re-renders a JSONL file with no model call. `/resume` (`repl.ts:47-79`) calls `readRecording` (`resume.ts`), which folds events back into `HistoryItem[]` and passes them to `agent.resume`. Reasoning deltas, opaque continuations, compaction summaries, and unfinished tool calls are not preserved by that fold.

There is no separate planning step: planning is the model's own tool-calling loop bounded by `maxTurns`. There is no task graph, checkpoint, or recovery after a process restart beyond the lossy transcript reconstruction.

## 5. Implementation status

Summary; full evidence and per-file notes are in [implementation-evidence.md](implementation-evidence.md).

| Component                                        | Status                       | Key evidence                                                                                              |
| ------------------------------------------------ | ---------------------------- | --------------------------------------------------------------------------------------------------------- |
| Agent loop / history owner                       | Implemented                  | `internal/agent.ts` `createAgent`, `run`, `turn`, `dispatch`                                              |
| Reasoning / planning                             | Partial                      | Model-driven tool loop; `AgentConfig.reasoning.effort`; no planner or task decomposition                  |
| Tool registry and 4 tools                        | Implemented                  | `tools/index.ts`, `read.ts`, `edit.ts`, `bash.ts`, `list.ts`; real fs/shell tests                         |
| Model provider abstraction                       | Absent                       | `provider.ts` is Codex-specific; `design.md:246-248` rejects provider injection                           |
| Model catalog and selection                      | Implemented                  | `models.ts` `fetchModels`, `resolveModel`, `pickDefault`, `contextBudget`                                 |
| Streaming and SSE folding                        | Implemented                  | `sse.ts`, `provider.ts:100-140`                                                                           |
| Auth / token lifecycle                           | Implemented                  | `auth.ts`: single-flight refresh, CAS write-back, 401 retry in `agent.ts:127-134`                         |
| Memory / context management                      | Implemented (in-process)     | `context.ts`, `HistoryItem` union, `agent.resume`                                                         |
| Summarising compaction                           | Implemented, uncommitted     | `agent.ts:155-192`, `summary` item in `types.ts:35`; `design.md:166-167` still says truncation only       |
| Task state / checkpoints / recovery              | Partial                      | JSONL recording + lossy `resume.ts`; no task store or checkpoint                                          |
| Filesystem/shell/browser/secrets/scheduler ports | Absent                       | Tools import `node:fs`/`node:child_process`; no capability interfaces                                     |
| Permissions / approval                           | Partial                      | Core allowlist `approval.ts`, CLI prompts `approve.ts`; no path containment or sandbox                    |
| CLI (one-shot + REPL)                            | Implemented                  | `main.ts`, `repl.ts`; flags `--model`, `--think`, `--yes`, `--record`, `--replay`, `--watch`, `--classic` |
| Ink TUI                                          | Partial, untracked           | `tui/ink-app.tsx`; no tests; `main.ts:176` passes options with `as any`                                   |
| Classic renderer                                 | Implemented                  | `render.ts`, `format.ts`, exhaustive `never` switch                                                       |
| Headless API / server                            | Absent                       | No server code; `Bun.serve` only in tests                                                                 |
| Embedded SDK                                     | Partial                      | `@morse/core` public API; no host lifecycle or capability injection                                       |
| Configuration / env                              | Partial                      | `AgentConfig` only; no config file or env-var layer                                                       |
| Hot reload (dev)                                 | Implemented                  | `core/internal/hot.ts`, `cli/hot.ts`; `--watch`                                                           |
| Diagnostics                                      | Implemented but unwired      | `doctor.ts` has no `--doctor` flag in `main.ts`                                                           |
| Markdown streaming                               | Scaffolded                   | `markdown.ts` returns text unchanged, `flush()` returns `""`; unused                                      |
| Tests                                            | Implemented (strong in core) | 14 `*.test.ts` files; real integration tests for tools, provider, auth, loop                              |
| Docs                                             | Implemented but stale        | README and `docs/design.md` disagree with current code in several places                                  |

## 6. Architecture strengths

These are worth preserving; none should be rewritten without a specific reason.

1. **One deep module with a narrow public surface.** `createAgent(config)` returning `{ run, reset, resume }` hides OAuth, catalog, SSE, wire encoding, turn policy, tools, compaction, and event delivery. `packages/core/package.json` exposes only `.` from `src/index.ts`, so consumers cannot import internals. This is already a good shared-core candidate.
2. **Atomic tool exchanges.** `HistoryItem` includes `{ kind: "tool_round", call, result }`, making a half-committed call/result pair unrepresentable (`types.ts:34`, `agent.ts:268`).
3. **Schema as single source of truth.** Each tool has one Zod schema used for both the JSON schema sent to the model and argument validation at dispatch (`tools/index.ts:34-43`, `66-77`).
4. **One wire boundary.** All Codex-specific encoding and SSE folding live in `provider.ts`/`sse.ts`; tool arguments are parsed there once. This is the natural seam for a future provider adapter.
5. **Careful credential handling.** Token refresh is single-flight, writes back only on rotation, uses a temp file plus rename, and uses compare-and-swap to avoid clobbering the Codex CLI (`auth.ts:102-121`, `184-203`). No secret values are logged by the doctor.
6. **Compaction keeps work intact.** Newest group is always kept; tool rounds are never split; summarisation falls back to truncation (`context.ts:67-86`, `agent.ts:227-231`).
7. **Exhaustive event handling.** The classic renderer switches on the full `AgentEvent` union with a `never` check (`render.ts:49-52`), so new event types become compile errors in the UI.
8. **Real tests, not proxies.** Tools run against real temp files and processes; provider and auth tests use local HTTP servers; the loop test drives a full tool round against a fake Codex server. This gives a reliable safety net for refactoring.
9. **UI ownership is conceptually correct.** Core decides approval _policy_; the caller supplies the _human_ interaction through `ToolContext.approve`. That split is exactly what a headless or embedded runtime needs.
10. **Recording/replay seam.** `AgentEvent` JSONL plus `agent.resume(items)` is a plausible starting point for session portability once the reconstruction is made lossless.

## 7. Architecture weaknesses and risks

Ordered by how much they block the target direction.

1. **Hardcoded single provider; abstraction explicitly rejected.** `provider.ts` imports `CODEX_BASE_URL` and builds Codex-specific bodies; `agent.ts` imports `requestTurn` directly. `docs/design.md:246-248` rejects provider injection because "one provider exists by product definition". That decision directly conflicts with goal D and must be reversed deliberately, not worked around.
2. **Core is coupled to one machine.** `agent.ts:9` imports `hot`, `platform.ts` reads `node:os`/`node:fs` and hardcodes `C:\Program Files\Git\...`, tools import `node:fs` and `node:child_process`, `auth.ts` defaults to `~/.codex/auth.json`, `instructions.ts` tells the model which shell it is in. There is no interface through which another environment could supply these.
3. **No capability interfaces or availability reporting.** A cloud or embedded runtime cannot declare that, for example, a browser or local terminal is unavailable. The agent would simply fail at import or call time. Goal B is entirely unimplemented.
4. **`hot` is a mutable module singleton.** `export const hot = { requestTurn, fetchModels, tools, instructions, toolsVersion }` (`core/internal/hot.ts:17-23`) is shared by every `createAgent` instance in a process. A dev reload in one session changes behaviour for all agents. That is acceptable for a single-session CLI but wrong for embedded or multi-tenant use.
5. **Approval can be bypassed by shell syntax.** `approval.ts` classifies by command word only, splitting on `&& || | ; \n`. It does not consider redirections, command substitution, or mutating flags. `sed -i …` is auto-approved because `sed` is in `READ_ONLY_COMMANDS`; `awk … > file` is auto-approved because `>` is not an operator and `awk` is allowlisted. This is a security boundary risk, not merely a gap.
6. **No path containment.** `read.ts:24`, `edit.ts:24`, and `list.ts:30` use `resolve(ctx.cwd, args.path)`. Absolute paths and `..` escape the working directory. `instructions.ts:21` says "Stay inside the working directory", but that is a prompt request, not an enforced rule.
7. **No isolation.** `instructions.ts:20` states "Nothing is sandboxed. Commands run with the user's own permissions." This is fine for the current local tool but makes cloud/embedded execution unsafe without a new boundary.
8. **Divergent approval implementations.** Core `approval.ts` uses an allowlist; CLI `approve.ts` remembers a _pattern_; the TUI `ink-app.tsx:81,107` remembers an _exact command string_. Three memories of "allowed" with different semantics will drift.
9. **Documentation drift.** `docs/design.md:166-167` says compaction is truncation-only while `agent.ts` now summarises; `design.md:240-250` documents alternatives rejected that are now partly needed; README describes the append-only renderer while the default interactive path is the Ink TUI. The design document can no longer be trusted as the contract without updating it.
10. **Dead and stub code.** `doctor.ts` is fully written but unreachable (no `--doctor` in `main.ts`). `markdown.ts` is a stub with a type-only reference in `session.ts:2,65`. `main.ts:176` passes TUI options with `as any`, and `core/hot.ts:20` casts `ToolEntry[]` to `Tool[]`. Escape hatches around unclear types.
11. **Lossy recovery.** `resume.ts:112-115` discards reasoning deltas; it does not reconstruct `continuation` opaque reasoning or `summary` items, and `run_complete` flushes text without preserving backend reasoning. Resumed sessions may not satisfy a backend that requires replaying reasoning with `store: false`.
12. **No task/checkpoint model.** A process restart loses turn count, task state, approvals remembered for the session, and any in-flight work. There is no durable job concept for a cloud daemon.
13. **No credential portability or secure transfer.** Auth is a fixed local file path. There is no notion of importing/exporting a credential _handle_ backed by a secret store; copying the JSONL recording does not carry identity or permission, which is the correct default but leaves goal E unaddressed.
14. **Test blind spots.** No direct tests for `models.ts`, `platform.ts`, `sse.ts`, `summarize`, compaction stop reasons, 401 retry, `main.ts`, TUI, or `doctor.ts`; `index.test.ts` is a `typeof` placeholder. Some tool tests hardcode Windows PowerShell commands and a fixed Git Bash path.
15. **Non-Windows portability is shaky.** `resolveShell()` returns `"git-bash"` on any non-win32 platform (`platform.ts:22-25`), while `shellInvocation` then falls back to a literal `"bash.exe"` if the Windows candidate is absent (`platform.ts:35`). This is Windows-first code with a nominal non-Windows branch.
16. **User-visible dead end.** `turn_limit` and `context_limit` return `text: ""` (`agent.ts:225,280`). A long task can finish with no answer and only a status line.

## 8. Compatibility assessment

| Target principle                        | Fit                  | Assessment                                                                                                                                                                                                                                                                                 |
| --------------------------------------- | -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| A. One shared agent core                | **Good partial fit** | `createAgent` is already UI-agnostic and owns reasoning state, tools, memory, and orchestration. The CLI is a consumer, not a second agent. But the core imports machine-specific modules and wins its own dependencies, so it is not yet environment-independent.                         |
| B. Environment-independent capabilities | **Mostly absent**    | No ports for filesystem, shell, storage, scheduling, secrets, browser, or isolated compute. There is no "unavailable capability" signal. The nearest thing is `ToolContext`, which only carries `cwd`, `shell`, `signal`, and `approve`.                                                   |
| C. Multiple deployment environments     | **Local only**       | A local CLI exists; headless behaviour exists only as one-shot CLI mode; cloud and embedded are absent. The _dimensions_ are partially composable already (`cwd`, `baseUrl`, `approve`, `onEvent`, `signal`), which is a useful seed, but there is no shared runtime abstraction for them. |
| D. Provider-independent models          | **Conflict**         | One Codex backend, hardcoded headers and endpoints, and a design document that explicitly rejects injection. `hot.requestTurn` is a runtime swap slot, not a provider interface.                                                                                                           |
| E. Portability                          | **Partial**          | `agent.resume(HistoryItem[])` and JSONL recording give a conversation-transport format. Identity, configuration, permissions, and credentials are not transferable, and the reconstruction is lossy. Secure transfer has not been designed.                                                |

Overall: the _shape_ of the core is compatible; its _dependencies_ are not. That is the best possible starting point for an evolutionary change.

## 9. Recommended target architecture

Do not replace the existing packages. Extend them at three existing seams: the public factory, the tool context, and the provider call.

### Keep unchanged in principle

- `packages/core` as the shared intelligence and execution core, and `apps/cli` as a UI package that depends only on core's public API.
- The public API shape: `createAgent`, `run(prompt, { onEvent, signal })`, `reset`, `resume`, `AgentEvent`, `RunResult`.
- The tool registry pattern (`defineTool`, one Zod schema per tool) and the atomic `tool_round` history item.
- The classic renderer and hot-reload dev workflow as CLI-only concerns.
- Existing naming (`TOOLS`, `ToolContext`, `AgentEvent`, `hot`) where it still describes the thing.

### Add a small set of ports in core

Define interfaces in `packages/core/src/ports/` (or `internal/ports/` if you want to preserve the current layout initially). Keep them deep and few:

- `ModelProvider`, `streamTurn(request): Promise<TurnOutput>` with deltas via callback, independent of Codex wire format.
- `CredentialSource`, `access(): Promise<{ bearer, account }>` and `invalidate()`. The existing `TokenSource` already has this shape.
- `FileSystem`, read text, write text, stat/lstat, list; enough for the four tools.
- `CommandRunner`, `run(command, opts): Promise<ToolResult>` plus cancellation; replaces direct `spawn` and `shellInvocation`.
- `ApprovalGate`, `approve(request): Promise<boolean>`; the existing `ToolContext.approve` is already this.
- `SessionStore` / `CheckpointStore`, append events, load a snapshot, save a checkpoint.
- `Clock`, only if scheduling is introduced later; not needed now.

`createAgent(config)` should accept an optional `deps` object whose defaults are the current implementations. This makes the first migration step behaviour-preserving: the CLI keeps working with zero flag changes, and embedded hosts can inject their own adapters.

### Move environment-specific code into adapters

Put adapters in a new `packages/adapters/*` (separate packages, so core has no path back into them):

- `adapters/codex/`, today's `provider.ts`, `sse.ts`, `models.ts`, `auth.ts`, and `platform.ts` endpoint constants, implementing `ModelProvider` and `CredentialSource`. This is a file move, not a rewrite; the tests follow it.
- `adapters/local/`, `node:fs` implementation of `FileSystem`, `node:child_process` implementation of `CommandRunner`, local auth-file credential source. Today's `platform.ts` shell detection lives here.
- `adapters/headless/`, auto-deny or policy-based `ApprovalGate`, file/JSONL `SessionStore`.
- `adapters/cloud/`, durable `SessionStore`, secret-manager-backed credentials, scheduler (when those exist).
- `adapters/embedded/`, no implementation; the host supplies adapters from its own backend.

Core then depends only on port types and Zod. Tools take `FileSystem`/`CommandRunner` from an extended `ToolContext` instead of importing Node modules.

### Deployment is composition, not four agents

A single `createAgent` is assembled differently per deployment:

| Dimension             | Where it is expressed                              | Example                                   |
| --------------------- | -------------------------------------------------- | ----------------------------------------- |
| Execution location    | Injected `FileSystem` / `CommandRunner`            | local adapters vs container/host adapters |
| Interaction interface | `onEvent` consumer and entry point                 | CLI renderer, HTTP handler, SDK callback  |
| Lifecycle             | Who owns the agent instance and its `SessionStore` | REPL loop, daemon, host application       |

A cloud deployment with no UI is the same core with cloud adapters and an `onEvent` sink that logs. A local headless deployment is the same core with local adapters and a one-shot CLI or webhook entry. Do not create `LocalAgent`, `CloudAgent`, etc.

### Entry points

- Keep `apps/cli/src/main.ts` as the CLI entry; it becomes one composition root among several.
- Add a headless entry later (for example `apps/server/src/index.ts`) that maps HTTP/webhook requests to `agent.run` and streams `AgentEvent`s.
- Treat `@morse/core`'s public API as the SDK. Add a thin `packages/sdk` only if hosts need a nicer lifecycle wrapper; it should not contain agent logic.
- Wire `doctor.ts` as a CLI flag now. It is finished code and cheap to expose. Decide whether `markdown.ts` becomes a real stream renderer or is deleted; do not leave it as a typed stub.

### Unavailable capabilities

Each port should have an explicit "unavailable" result rather than throwing an import error. For example, an embedded host without a terminal injects a `CommandRunner` that returns `{ ok: false, error: "terminal unavailable in this environment" }`, which is then fed back to the model like any other tool failure. This uses the existing tool-failure-as-data pattern.

### Credentials and portability

Keep the JSONL event log as a human-readable transcript, but make checkpoints a separate artifact. Define a credential _reference_ (for example `{ kind: "secret-store", id }`) that can travel in an export, never token material. `auth.ts`'s CAS write-back logic should move intact into the Codex adapter so the Codex CLI sharing guarantee is preserved.

### Conflict to resolve explicitly

The target provider abstraction conflicts with a well-reasoned past decision in `docs/design.md`: provider injection was rejected to avoid speculative interfaces and invalid combinations when only one provider existed. The better approach now is **not** to force `new Agent({ provider })` for its own sake. Wait until a second real provider exists, or until an embedded host actually needs to supply one, then extract `ModelProvider` from the code that is already isolated in `provider.ts`. Keep the port small and derived from `TurnRequest`/`TurnOutput`, which are already provider-neutral in shape apart from `bearer` and `account`.

## 10. Migration roadmap

Ordered by dependency; each step should end in a state where `bun run check`, `bun run test`, and a real CLI task still pass.

1. **Stabilise the baseline (small, independent).** Wire `morse --doctor`. Resolve `markdown.ts` (implement or delete). Update `docs/design.md` so compaction and the TUI match the code. Add direct tests for `models.ts`, `sse.ts`, and the compaction path. This removes false signals before structural work.
2. **Introduce ports with defaults (foundation).** Define `ModelProvider`, `CredentialSource`, `FileSystem`, `CommandRunner`, `ApprovalGate`, `SessionStore` as types only. Change `createAgent(config)` to accept `config.deps`, defaulting to today's implementations. No behaviour change. This is the critical step: all later work hangs off it.
3. **Harden the security boundary before exposing new environments.** Add path containment to `FileSystem`/tools (reject absolute paths and `..` escapes unless explicitly granted). Fix `needsApproval` to account for redirections, substitutions, and mutating flags, or replace the allowlist with an explicit deny-by-default policy at the boundary. Consolidate the three approval memories into one `ApprovalGate` implementation shared by classic and TUI.
4. **Move Codex and local code behind the ports (mechanical).** Relocate `provider.ts`, `sse.ts`, `models.ts`, `auth.ts`, and platform constants into `adapters/codex/`; move `spawn`/`node:fs` calls into `adapters/local/`. Keep the existing tests with the code they test. Prove with the existing live probes (`verify-auth.ts`, `verify-turn.ts`) and the offline loop test.
5. **Replace the `hot` singleton with instance-scoped injection.** Keep `--watch` by rebinding a factory that produces new adapter instances, not by mutating global slots. Needed before any second agent instance can exist in one process.
6. **Add durable sessions and checkpoints.** Extend the recorder to capture enough to rebuild history losslessly (assistant continuations, summaries, atomic tool rounds). Introduce `SessionStore` with snapshot/append. Portability of identity/config waits for step 8.
7. **Prove provider independence with a second adapter.** Only after step 4: implement one other `ModelProvider` and run the same loop tests against it. If this proves costly, the port is wrong. Revisit its shape rather than adding special cases.
8. **Add a headless entry point using the unchanged core.** Map one API/webhook route to `agent.run`, stream events, and use headless adapters. Then add cloud and embedded adapters as real hosts appear.
9. **Design secure credential transfer.** Define credential references and a secret-store contract; never export token material. Keep the Codex CLI shared-file behaviour as the local adapter's default.

Steps 1 and 2 can overlap with nothing else; steps 3-4 are independent after step 2 but step 3 must finish before any cloud/embedded work. Step 5 is a prerequisite for embedded multi-instance correctness. Steps 7-9 are staged by demonstrated need, not by calendar.

## 11. Critical decisions

Settle these before implementation starts:

1. **Reverse the "no provider abstraction" decision?** The target requires provider independence; `design.md` rejects it. Decide explicitly, and derive the port from real `TurnRequest`/`TurnOutput` usage rather than guessing a generic model API.
2. **Port granularity.** Prefer a few deep ports (`FileSystem`, `CommandRunner`, `ModelProvider`, `CredentialSource`, `ApprovalGate`, `SessionStore`) over many tiny ones. The current `ToolContext` is a good model: one object handed to code that needs capabilities.
3. **Path policy.** Should local tools be jailed to `cwd`, or should explicit grants be the unit? A jail is safer and matches the prompt's stated rule; grants are more flexible for coding tasks that touch sibling files. This must be decided before step 3.
4. **Approval policy ownership.** Does a cloud/embedded host get to override core's read-only classification, or does core remain authoritative? The current split ("core policy, UI human") suggests core stays authoritative and hosts supply the interaction only.
5. **Credential transfer model.** What does a portable agent reference instead of a token: a secret-store ID, a URI, or a host capability handle? Copying `auth.json` into an export must be ruled out explicitly.
6. **Session identity.** What survives a move. `cacheKey`, tracker state, remembered approval patterns, model choice, instructions? `reset()` and `resume()` currently regenerate `cacheKey` and reset the tracker, which may or may not be correct for a migrated session.
7. **`hot` reload vs instance injection.** Keep the singleton as a CLI-only dev feature, or remove it entirely once injection exists? Keeping both risks two sources of truth.
8. **TUI vs classic renderer.** Both are live. Decide whether the Ink TUI replaces the append-only renderer or remains an opt-in mode. `--classic` currently exists only to go back.
9. **What "unavailable capability" means to the model.** A tool result with an error string (the existing pattern) versus a different event type. The former avoids widening `AgentEvent`.

## 12. Questions and unknowns

- Are the uncommitted changes (TUI, doctor, resume, tests, summarising compaction) intended to be part of the architecture going forward, or experimental? The audit treats them as current state.
- Is the Ink TUI meant to be the default interactive interface, with `render.ts` kept only for headless replay? Nothing in the docs says so.
- Is `morse --doctor` intended to exist? `doctor.ts` is complete but has no flag.
- Is `markdown.ts` meant to become a streaming markdown renderer? It is referenced only as a type and lives in the session slot.
- Does the backend actually require replaying opaque reasoning items when `store: false`? `docs/design.md:252-259` lists this as open; `resume.ts` currently cannot replay them.
- Are additional model providers a near-term requirement or a future one? This sets the urgency of step 6 versus step 7 in the roadmap.
- Which secret store is available in the target cloud and embedded environments? No such integration exists yet.
- Must the local adapter continue sharing `~/.codex/auth.json` with the Codex CLI in every deployment? The current CAS logic exists specifically to protect that.
- Should long-running tasks survive process restart, or is a task expected to finish within one `run()` call? This determines whether `CheckpointStore` is needed at all.
- Is there an intended host application for the embedded runtime? Without one, the SDK port shape is guesswork.
- What CI exists outside the repository (if any)? Only local `lefthook` gates were found.

---

See [implementation-evidence.md](implementation-evidence.md) for the per-component evidence table, test coverage matrix, and script inventory.
