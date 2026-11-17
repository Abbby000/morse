# Implementation status and evidence

Companion to [architecture-audit.md](architecture-audit.md). This file holds the detailed component matrix, the file/symbol index, test coverage, and the documentation-drift evidence so the main report stays readable.

Audit date: 2026-11-18. Scope: on-disk working tree, including uncommitted and untracked files.

## Status definitions

| Status      | Meaning                                                                       |
| ----------- | ----------------------------------------------------------------------------- |
| Implemented | Working code exists and is reachable from a real entry point                  |
| Partial     | Working pieces exist but the capability is incomplete or not generally usable |
| Scaffolded  | Types/structure exist; behaviour is missing or a no-op                        |
| Planned     | Mentioned in docs/config; no implementation                                   |
| Absent      | No evidence in the repository                                                 |

## Component matrix

| #   | Component                       | Status                   | Evidence                                                                                                                | Notes                                                                                    |
| --- | ------------------------------- | ------------------------ | ----------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| 1   | Agent loop                      | Implemented              | `packages/core/src/internal/agent.ts`: `createAgent`, `run`, `turn`, `requestOnce`, `dispatch`                          | Single-instance guard `running`; `maxTurns` default 200                                  |
| 2   | Reasoning / planning            | Partial                  | `types.ts`: `AgentConfig.reasoning.effort`; `AgentEvent.reasoning_delta`; `provider.ts:110-113`                         | Model decides tool use; no planner, no decomposition, no goal/task graph                 |
| 3   | Tool registry                   | Implemented              | `tools/index.ts`: `TOOLS`, `defineTool`, `findTool`, `toolDefinitions`, `runToolIn`                                     | One Zod schema per tool drives schema and validation                                     |
| 4   | `read` tool                     | Implemented              | `tools/read.ts`: `ReadArgsSchema`, `readTool.execute`                                                                   | Numbered lines, BOM strip, binary NUL probe, paging; no path containment                 |
| 5   | `edit` tool                     | Implemented              | `tools/edit.ts`: `EditArgsSchema`, `editTool.execute`, `detectEol`                                                      | Exact-string replace, CRLF/BOM restore, ambiguity check; no path containment             |
| 6   | `bash` tool                     | Implemented              | `tools/bash.ts`: `bashTool.execute`, `runCommand`                                                                       | `spawn` with arg array, no `shell: true`, abort kills child, 100k char cap               |
| 7   | `list` tool                     | Implemented              | `tools/list.ts`: `listTool.execute`, `walk`                                                                             | `lstat`/`realpath`, never follows links, 500-line cap                                    |
| 8   | Approval policy                 | Partial                  | `approval.ts`: `READ_ONLY_COMMANDS`, `splitSegments`, `needsApproval`                                                   | Command-word allowlist; ignores redirection/substitution/mutating flags                  |
| 9   | Approval UI (classic)           | Implemented              | `packages/cli/src/approve.ts`: `createApprover`, `commandPattern`, `matchesPattern`                                     | Remembers a pattern for the session; word-boundary rules                                 |
| 10  | Approval UI (TUI)               | Partial                  | `tui/ink-app.tsx:78-118`: `askApproval`, `choose`                                                                       | Remembers exact command strings, not patterns; no tests; untracked                       |
| 11  | Model provider abstraction      | Absent                   | `provider.ts` imports `CODEX_BASE_URL`; `agent.ts:11,99` calls `hot.requestTurn`; `design.md:246-248` rejects injection | `baseUrl` override exists only for offline tests, not a port                             |
| 12  | Model request / wire encoding   | Implemented              | `provider.ts`: `requestTurn`, `encodeHistory`, `toToolCall`                                                             | Codex Responses format, `store: false`, `prompt_cache_key`                               |
| 13  | Streaming / SSE                 | Implemented              | `sse.ts`: `parseSse`, `parseFrame`; `provider.ts:100-140`                                                               | Pure frame parser + fold in one file                                                     |
| 14  | Model catalog / selection       | Implemented              | `models.ts`: `fetchModels`, `pickDefault`, `resolveModel`, `contextBudget`                                              | Live per-account catalog; review models filtered; effort validated by caller             |
| 15  | Auth / token source             | Implemented              | `auth.ts`: `createTokenSource`, `refresh`, `writeBackIfRotated`, `current`                                              | Single-flight, CAS write-back on rotation only, JWT expiry parsing                       |
| 16  | 401 recovery                    | Implemented              | `agent.ts:127-134`                                                                                                      | Invalidate token, re-read, retry once                                                    |
| 17  | Context tracking / compaction   | Implemented              | `context.ts`: `createContextTracker`, `estimateTokens`, `groupHistory`, `planCompaction`, `digest`                      | Newest group always kept; tool round never split                                         |
| 18  | Summarising compaction          | Implemented, uncommitted | `agent.ts:155-192`: `summarize`; `types.ts:35`: `role: "summary"` item; `provider.ts:239-251` encodes it                | Low-effort tool-free model call; falls back to truncation                                |
| 19  | History / memory                | Implemented (in-process) | `types.ts`: `HistoryItem`; `agent.ts:66,203,241-269,285-296`                                                            | In-memory array; `reset`, `resume`                                                       |
| 20  | Session recording / replay      | Implemented              | `cli/record.ts`: `createRecorder`, `replayFile`; `main.ts:101-105`, `191-195`                                           | JSONL events; `--record`, `--replay`                                                     |
| 21  | Session resume                  | Partial                  | `cli/resume.ts`: `readRecording`, `parseRecording`; `repl.ts:47-79`                                                     | Lossy: drops reasoning, continuations, summaries, unfinished calls; synthesised call ids |
| 22  | Checkpoints / task state        | Absent                   | No store, snapshot, or job concept                                                                                      | Only in-memory `history`, `tracker`, `running`                                           |
| 23  | Filesystem capability interface | Absent                   | `read.ts:1`, `edit.ts:1`, `list.ts:1` import `node:fs/promises`                                                         | No port; environment cannot substitute storage                                           |
| 24  | Terminal capability interface   | Absent                   | `bash.ts:1` imports `node:child_process`; `platform.ts` hardcoded shells                                                | No port; no "unavailable" signal                                                         |
| 25  | Shell detection                 | Partial                  | `platform.ts`: `resolveShell`, `shellInvocation`, `GIT_BASH_CANDIDATES`                                                 | Windows-first; non-Windows branch still falls back to `bash.exe`                         |
| 26  | Browser automation              | Absent                   | No browser/driver dependency or code                                                                                    | —                                                                                        |
| 27  | Persistent storage (DB)         | Absent                   | No database dependency or client                                                                                        | JSONL file is the only durable artefact besides auth                                     |
| 28  | Scheduling / background jobs    | Absent                   | No timer, cron, queue, or daemon code                                                                                   | One-shot CLI and interactive REPL only                                                   |
| 29  | Secrets management              | Partial                  | `auth.ts` reads/refreshes one fixed Codex auth file; `doctor.ts` measures tokens without printing them                  | No generic secret store, no credential portability, no import/export contract            |
| 30  | Isolated compute / sandbox      | Absent                   | `instructions.ts:20`: "Nothing is sandboxed."                                                                           | No container, VM, or filesystem jail                                                     |
| 31  | CLI one-shot / REPL             | Implemented              | `cli/main.ts`, `cli/repl.ts`                                                                                            | Slash commands `/help`, `/reset`, `/resume`, `/exit`; SIGINT abort/exit                  |
| 32  | Classic renderer                | Implemented              | `cli/render.ts`, `cli/format.ts`, `cli/session.ts`                                                                      | Append-only; exhaustive switch with `never` check; `NO_COLOR`, width truncation          |
| 33  | Ink TUI                         | Partial, untracked       | `cli/tui/app.ts`, `ink-app.tsx`, `types.ts`                                                                             | Full state reducer and approval UI; no tests; `main.ts:176` uses `as any`                |
| 34  | Headless API / server           | Absent                   | No server code in production; `Bun.serve` only in `*.test.ts`                                                           | One-shot CLI is the closest behaviour                                                    |
| 35  | Embedded SDK                    | Partial                  | `core/src/index.ts` public exports; `Agent` type in `agent.ts:36-41`                                                    | No host lifecycle, no capability injection, no config file                               |
| 36  | Configuration / environment     | Partial                  | `types.ts`: `AgentConfig`; `main.ts`: `parseArgs`                                                                       | No env-var or config-file layer; `baseUrl` and `authFile` exist as overrides             |
| 37  | Hot reload (dev)                | Implemented              | `core/internal/hot.ts`, `cli/hot.ts`, `--watch` in `main.ts:119-127`                                                    | Module-level global slots; dev aid, not an architecture seam                             |
| 38  | Diagnostics                     | Implemented, unwired     | `cli/doctor.ts`: `runDoctor`, `formatReport`, `readFont`                                                                | No `--doctor` flag in `main.ts`; no test file                                            |
| 39  | Markdown streaming              | Scaffolded               | `cli/markdown.ts`: `createMarkdownStream` returns text; `flush()` returns `""`                                          | Type-only reference in `session.ts:2,65`; never called                                   |
| 40  | Error model                     | Implemented              | `errors.ts`: `MorseError`, `ErrorKind`                                                                                  | `auth`, `network`, `provider`, `cancelled`; tool failures are data                       |
| 41  | Build / compile                 | Implemented              | `package.json:13`: `bun build --compile … dist/morse.exe`                                                               | Single exe                                                                               |
| 42  | Pre-commit gates                | Implemented              | `lefthook.yml`: types, tests, format, 50 KB size gate                                                                   | `scripts/check-size.ts`, `scripts/check-font.ts`                                         |
| 43  | CI workflow                     | Absent                   | No `.github/` directory or CI config found                                                                              | Only local hooks                                                                         |
| 44  | Design documentation            | Partial                  | `README.md`, `docs/design.md`                                                                                           | Substantially stale in several places (see below)                                        |

## File and symbol index

Core public surface — `packages/core/src/index.ts`:

- `createAgent`, `Agent`
- `MorseError`, `ErrorKind`
- `listModels`, `ModelSummary`
- `startHotReload`
- Types: `AgentConfig`, `AgentEvent`, `ApprovalRequest`, `HistoryItem`, `RunOptions`, `RunResult`, `StopReason`, `ToolCallInfo`, `ToolResult`, `Usage`

Core internals:

| File                       | Important symbols                                                                                                                                                                                                                |
| -------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `internal/agent.ts`        | `createAgent`, `DEFAULT_MAX_TURNS`, `ensureReady`, `requestOnce`, `turn`, `contextPercent`, `dispatch`, `summarize`, `preview`                                                                                                   |
| `internal/provider.ts`     | `ToolSchema`, `TurnRequest`, `TurnOutput`, `requestTurn`, `decodeEvent`, `readUsage`, `toToolCall`, `encodeHistory`                                                                                                              |
| `internal/sse.ts`          | `SseFrame`, `parseSse`, `parseFrame`                                                                                                                                                                                             |
| `internal/auth.ts`         | `TokenSource`, `TokenSourceOptions`, `createTokenSource`, `readAuthFile`, `accountIdOf`, `writeBackIfRotated`, `refresh`, `current`, `jwtExpiry`, `jwtClaim`                                                                     |
| `internal/models.ts`       | `ModelInfo`, `fetchModels`, `pickDefault`, `resolveModel`, `contextBudget`, `listModels`, `REVIEW_SLUG`, `generalModels`                                                                                                         |
| `internal/context.ts`      | `ContextTracker`, `createContextTracker`, `estimateTokens`, `groupHistory`, `CompactionPlan`, `planCompaction`, `digest`                                                                                                         |
| `internal/platform.ts`     | `ShellKind`, `resolveShell`, `shellInvocation`, `defaultAuthFile`, `CLIENT_VERSION`, `CODEX_BASE_URL`                                                                                                                            |
| `internal/approval.ts`     | `READ_ONLY_COMMANDS`, `OPERATORS`, `splitSegments`, `commandWord`, `needsApproval`                                                                                                                                               |
| `internal/instructions.ts` | `baseInstructions`                                                                                                                                                                                                               |
| `internal/hot.ts`          | `hot`, `HotParts`, `startHotReload`, `reloadModule`, `TOOL_EXPORTS`                                                                                                                                                              |
| `internal/errors.ts`       | `ErrorKind`, `MorseError`                                                                                                                                                                                                        |
| `internal/types.ts`        | `AbsolutePath`, `AccountId`, `StopReason`, `Usage`, `ToolResult`, `ToolCall`, `OpaqueReasoning`, `HistoryItem`, `ApprovalRequest`, `ToolContext`, `ToolCallInfo`, `AgentEvent`, `RunOptions`, `RunResult`, `AgentConfig`, `Tool` |
| `internal/tools/index.ts`  | `ToolEntry`, `ToolDefinition`, `defineTool`, `TOOLS`, `REGISTRY`, `toolNames`, `findTool`, `toolDefinitions`, `runToolIn`, `runTool`                                                                                             |

CLI:

| File                      | Important symbols                                                                                                                                     |
| ------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| `cli/src/main.ts`         | `Options`, `parseArgs`, `emit`, `ensureReader`, `canUseTui`, `tuiApprove`                                                                             |
| `cli/src/repl.ts`         | `repl`, `onInterrupt`, `unquote`                                                                                                                      |
| `cli/src/render.ts`       | `setReasoningVisible`, `render`, `toolLine`, `resultBlock`, `runSummary`                                                                              |
| `cli/src/format.ts`       | `paint`, `dim`, `bold`, `accent`, `failure`, `terminalWidth`, `truncate`, `toolSummary`, `resultLines`, `formatTokens`, `installStyle`                |
| `cli/src/session.ts`      | `Style`, `style`, `colorEnabled`, `session`                                                                                                           |
| `cli/src/approve.ts`      | `Approver`, `splitSegments`, `words`, `commandPattern`, `matchesPattern`, `createApprover`                                                            |
| `cli/src/record.ts`       | `createRecorder`, `replayFile`                                                                                                                        |
| `cli/src/resume.ts`       | `ResumeError`, `Recording`, `readRecording`, `parseRecording`, `readCall`, `readResult`                                                               |
| `cli/src/doctor.ts`       | `Check`, `DoctorReport`, `DoctorOptions`, `runDoctor`, `failedChecks`, `reportExitCode`, `formatReport`, `readFont`                                   |
| `cli/src/hot.ts`          | `startCliHotReload`, `reloadModule`, `SWAPPABLE`                                                                                                      |
| `cli/src/markdown.ts`     | `MarkdownStream`, `createMarkdownStream` (stub)                                                                                                       |
| `cli/src/tui/app.ts`      | `StartTuiOptions`, `startTui`                                                                                                                         |
| `cli/src/tui/ink-app.tsx` | `InkTuiOptions`, `startInkTui`, `MorseTui`, `run`, `askApproval`, `choose`, `initialState`, `reduce`, `appendItem`, `appendText`, `finalizeStreaming` |

## Test coverage

14 test files, all using `bun:test`. Most core tests are real integration tests rather than mocks.

### Core

| File                           | Style                       | What it actually proves                                                                                                                                                                                                                                                                             |
| ------------------------------ | --------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `internal/tools/tools.test.ts` | Real integration            | Numbered `read` output, CRLF verbatim, binary refusal, paging, exact `edit` with CRLF/BOM, `bash` exit codes, 100k output cap, abort kills child, denial never runs, read-only auto-approves, `list` does not follow junctions, registry derives from `TOOLS`, bad args/unknown tool are results    |
| `internal/provider.test.ts`    | Real local HTTP             | 401 → auth error; non-2xx → provider error with status; malformed tool args → `argsError`; object args parsed; SSE folded through real `fetch`                                                                                                                                                      |
| `internal/agent.test.ts`       | Real local HTTP + temp fs   | Full turn with tool call and result fed back, usage accumulation, final answer, stop on no tools, provider called through `hot` slot                                                                                                                                                                |
| `internal/auth.test.ts`        | Real local HTTP + temp dirs | Usable token causes no network; refresh POST body; rotation writes back atomically preserving other keys; no rotation leaves file untouched; CAS skip; missing/malformed files → auth errors; two concurrent callers refresh once; malformed response → auth error. Real auth file is never touched |
| `internal/hot.test.ts`         | Unit + dynamic import       | `instructions.ts` and `tools/read.ts` reload replaces the slot; tools version bump; ignored names; test files never reloaded                                                                                                                                                                        |
| `internal/context.test.ts`     | Unit                        | Compaction keeps newest group, returns null when all fits, never splits tool rounds, summary starts a group, `digest` includes outcomes                                                                                                                                                             |
| `internal/approval.test.ts`    | Unit                        | Read-only commands pass, code-executing commands ask, chained segments checked, quoted operator not split, env assignment skipped                                                                                                                                                                   |

### CLI

| File                      | Style                    | What it actually proves                                                                                                                                                 |
| ------------------------- | ------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `cli/src/resume.test.ts`  | Hybrid (real fs + fakes) | 19 tests: history fold, reasoning excluded, atomic tool rounds, dropped unfinished calls, error messages, `/resume` via fake `Agent`/`Interface`, quoted paths, notices |
| `cli/src/approve.test.ts` | Unit                     | 12 tests: pattern extraction, word boundaries, chains, one-word exact match, once/always/deny, failed prompt denies, `--yes`                                            |
| `cli/src/render.test.ts`  | Unit (captures stdout)   | Tool line, result summary, failed reason, run summary on its own line, reasoning hidden by default                                                                      |
| `cli/src/format.test.ts`  | Unit                     | `toolSummary` per tool, `resultLines` per tool, truncation, `formatTokens`                                                                                              |
| `cli/src/record.test.ts`  | Real fs                  | Recorded events replay to the same events                                                                                                                               |
| `cli/src/hot.test.ts`     | Unit + dynamic import    | Renderer swap preserves session state; `format.ts` swap changes style slot; non-swappable files report restart                                                          |
| `cli/src/index.test.ts`   | Placeholder              | Only `typeof createAgent === "function"` and `typeof listModels === "function"`                                                                                         |

### Coverage gaps

No direct tests for `models.ts`, `platform.ts`, `sse.ts`, `errors.ts`, `createContextTracker`, `estimateTokens`, `summarize`, `context_limit`/`turn_limit` stop reasons, 401 retry in `agent.ts`, `reset`, `maxTurns`, `main.ts`/`parseArgs`, `doctor.ts`, `markdown.ts`, `session.ts` defaults, `format.ts` colour helpers, or any of `tui/`.

Other weaknesses noted while reading tests:

- `tools.test.ts` hardcodes `C:\Program Files\Git\bin\bash.exe` and uses PowerShell-specific commands; it skips with no assertions when that path is absent, even though `platform.ts` also accepts a `(x86)` path.
- `cli/hot.test.ts` mutates `session.turns` and `session.atLineStart` without restoring them, unlike the careful snapshot/restore in core's hot test.
- `record.test.ts` uses `Bun.sleep(50)` instead of ending the write stream explicitly.
- `approval.test.ts:4-9` is titled "read-only commands run without asking" but asserts `needsApproval("git status") === true`. The assertion is correct; the title is misleading.

### Manual scripts

| Script                        | Behaviour                                                                                                      | Wiring                                  |
| ----------------------------- | -------------------------------------------------------------------------------------------------------------- | --------------------------------------- |
| `scripts/verify-auth.ts`      | Real token acquisition, catalog fetch, prints presence/fields/default model/instruction preview. No assertions | Documented in README                    |
| `scripts/verify-turn.ts`      | One live streamed turn, prints text/calls/continuation/usage                                                   | Manual; not in `package.json` or README |
| `scripts/verify-tool-call.ts` | Two live turns with a fake `list_files` tool; exits 0 with "cannot be proved this run" if no call occurs       | Manual; undocumented                    |
| `scripts/verify-reasoning.ts` | One high-effort turn; dumps continuation item types and compares `encodeHistory` variants                      | Manual; undocumented                    |
| `scripts/check-size.ts`       | Fails on staged source files over 50 KB                                                                        | `lefthook.yml` pre-commit               |
| `scripts/check-font.ts`       | Parses TTF `name`/`cmap`; checks nine rendered glyphs                                                          | README Font section                     |

`verify-turn.ts`, `verify-tool-call.ts`, and `verify-reasoning.ts` hardcode `resolveModel(models, "gpt-5.6-luna")`; a catalog change would break them even though the CLI accepts the substring `luna`.

## Documentation drift

| Topic              | Doc says                                                                               | Code does                                                                                                                |
| ------------------ | -------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| Compaction         | `design.md:166-167`: "Truncation only. No summarization model call in v1."             | `agent.ts:159-192` summarises dropped groups via a low-effort model call, falling back to truncation                     |
| Interactive UI     | README: "The output is a stable transcript … Nothing is redrawn"                       | `main.ts:146-176` selects the Ink TUI by default for interactive TTY; `--classic` is needed for the append-only renderer |
| Provider injection | `design.md:246-248`: rejected as speculative                                           | Target architecture requires a provider port; decision must be revisited                                                 |
| `morse --doctor`   | `doctor.ts:2` comment describes the command                                            | No `--doctor` flag in `main.ts`; module is unreachable                                                                   |
| Open questions     | `design.md:252-259` lists reasoning replay, cache key, refresh rotation, default model | Code carries reasoning anyway, but `resume.ts` cannot reconstruct it; default is now derived from catalog priority       |

No claims in `docs/design.md` about auth flow, tool behaviour, or the wire contract were found to be contradicted by the implementation.

## Security evidence (no values exposed)

- `instructions.ts:20-21` tells the model "Nothing is sandboxed" and "Stay inside the working directory" — the second line is advisory only.
- `read.ts:24`, `edit.ts:24`, `list.ts:30` call `resolve(ctx.cwd, args.path)`; no containment check follows.
- `approval.ts:13-54` includes `sed`, `awk`, `env`, `find`, `jq`, and `tree` in `READ_ONLY_COMMANDS`; `OPERATORS` at line 56 is `["&&", "||", "|", ";", "\n"]`.
- `bash.ts:49-53` spawns without `shell: true`, which correctly prevents argument reinterpretation as flags, but the command string is still interpreted by the chosen shell.
- `auth.ts:118-120` writes to `${authFile}.morse.tmp` then renames, and only when the on-disk refresh token still matches the one used — no token values appear in logs or errors.
- `doctor.ts:3-6` documents that tokens are measured, never shown, and the account id is never read.
