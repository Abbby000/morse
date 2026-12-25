# Implementation evidence

Companion to [implementation-status.md](implementation-status.md). The component matrix stays there.

This file is a dated snapshot from the 2026-11-18 audit, updated 2026-11-30. Counts and file lists describe that tree. Confirm claims in code before you rely on them.

## File and symbol index

Paths are relative to the repository root.

Core public surface, `packages/core/src/index.ts`:

- `createAgent`, `Agent`, `splitSegments`
- `MorseError`, `ErrorKind`
- `createCoreRuntime`, `reloadCoreRuntime`, `startCoreRuntimeReload`, `CoreRuntime`
- `contextBudget`, `pickDefault`, `resolveModel`, `ModelSummary`
- `absolutePath`
- Port types `ApprovalGate`, `Credential`, `CredentialSource`, `FileStat`, `FileSystem`, `ModelCatalog`, `ModelInfo`, `ModelProvider`, `ToolSchema`, `TurnOutput`, `TurnRequest`, `CommandRunner`, `CommandRunOptions`, `ShellKind`
- Domain types `AbsolutePath`, `AccountId`, `AgentConfig`, `AgentEvent`, `ApprovalRequest`, `Deps`, `HistoryItem`, `OpaqueReasoning`, `RunOptions`, `RunResult`, `StopReason`, `Tool`, `ToolCall`, `ToolCallInfo`, `ToolContext`, `ToolResult`, `Usage`

Core internals:

| File                                            | Important symbols                                                                                                                                                                                                                                        |
| ----------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `packages/core/src/internal/agent.ts`           | `createAgent`, `DEFAULT_MAX_TURNS`, `MAX_REPEATED_CALLS`, `TRANSIENT_RETRIES`, `ensureReady`, `requestOnce`, `turn`, `contextPercent`, `lastAssistantText`, `dispatch`, `summarize`, `preview`, `Agent.snapshot`                                         |
| `packages/core/src/internal/context.ts`         | `ContextTracker`, `createContextTracker`, `estimateTokens`, `groupHistory`, `planCompaction`, `digest`                                                                                                                                                   |
| `packages/core/src/internal/model-selection.ts` | `REVIEW_SLUG`, `generalModels`, `pickDefault`, `resolveModel`, `contextBudget`, `ModelSummary`                                                                                                                                                           |
| `packages/core/src/internal/runtime.ts`         | `CoreRuntime`, `createCoreRuntime`, `TOOL_EXPORTS`, `startCoreRuntimeReload`, `reloadCoreRuntime`                                                                                                                                                        |
| `packages/core/src/internal/approval.ts`        | `READ_ONLY_COMMANDS`, `MUTATING_COMMANDS`, `WRAPPER_COMMANDS`, `SPLIT_OPERATORS`, `MUTATING_FLAGS`, `splitSegments`, `needsApproval`, `scan`, `commandOf`                                                                                                |
| `packages/core/src/internal/instructions.ts`    | `baseInstructions`                                                                                                                                                                                                                                       |
| `packages/core/src/internal/errors.ts`          | `ErrorKind`, `MorseError`                                                                                                                                                                                                                                |
| `packages/core/src/internal/types.ts`           | `AbsolutePath`, `absolutePath`, `AccountId`, `StopReason`, `Usage`, `ToolResult`, `ToolCall`, `OpaqueReasoning`, `HistoryItem`, `ApprovalRequest`, `ToolContext`, `Deps`, `ToolCallInfo`, `AgentEvent`, `RunOptions`, `RunResult`, `AgentConfig`, `Tool` |
| `packages/core/src/internal/tools/index.ts`     | `ToolEntry`, `ToolDefinition`, `defineTool`, `TOOLS`, `REGISTRY`, `toolNames`, `findTool`, `toolDefinitions`, `runToolIn`, `runTool`                                                                                                                     |
| `packages/core/src/internal/tools/paths.ts`     | `PathResolution`, `resolveInside`, `isInside`                                                                                                                                                                                                            |
| `packages/core/src/internal/tools/textfile.ts`  | `BINARY_PROBE_BYTES`, `looksBinary`, `stripBom`, `detectEol`, `restoreText`, `describeFsError`                                                                                                                                                           |
| `packages/core/src/internal/tools/read.ts`      | `ReadArgsSchema`, `readTool`                                                                                                                                                                                                                             |
| `packages/core/src/internal/tools/edit.ts`      | `EditArgsSchema`, `editTool`                                                                                                                                                                                                                             |
| `packages/core/src/internal/tools/write.ts`     | `WriteArgsSchema`, `writeTool`                                                                                                                                                                                                                           |
| `packages/core/src/internal/tools/bash.ts`      | `BashArgsSchema`, `bashTool`                                                                                                                                                                                                                             |
| `packages/core/src/internal/tools/list.ts`      | `ListArgsSchema`, `listTool`, `MAX_LINES`                                                                                                                                                                                                                |

Core ports:

| File                                     | Important symbols                                                                       |
| ---------------------------------------- | --------------------------------------------------------------------------------------- |
| `packages/core/src/ports/approval.ts`    | `ApprovalGate`                                                                          |
| `packages/core/src/ports/credentials.ts` | `Credential`, `CredentialSource`                                                        |
| `packages/core/src/ports/fs.ts`          | `FileStat`, `FileSystem`                                                                |
| `packages/core/src/ports/model.ts`       | `ToolSchema`, `TurnRequest`, `TurnOutput`, `ModelInfo`, `ModelProvider`, `ModelCatalog` |
| `packages/core/src/ports/runner.ts`      | `ShellKind`, `CommandRunOptions`, `CommandRunner`                                       |

Adapters:

| File                                      | Important symbols                                                                                                                                            |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `packages/adapters/codex/src/provider.ts` | `STREAM_STALL_MS`, `requestTurn`, `encodeHistory`, `toToolCall`, `decodeEvent`, `readUsage`                                                                  |
| `packages/adapters/codex/src/sse.ts`      | `SseFrame`, `parseSse`, `parseFrame`                                                                                                                         |
| `packages/adapters/codex/src/auth.ts`     | `TokenSource`, `TokenSourceOptions`, `createTokenSource`, `readAuthFile`, `accountIdOf`, `writeBackIfRotated`, `refresh`, `current`, `jwtExpiry`, `jwtClaim` |
| `packages/adapters/codex/src/models.ts`   | `fetchModels`, `listModels`                                                                                                                                  |
| `packages/adapters/codex/src/config.ts`   | `CLIENT_VERSION`, `CODEX_BASE_URL`, `defaultAuthFile`                                                                                                        |
| `packages/adapters/codex/src/index.ts`    | Package exports and `codexAdapter`                                                                                                                           |
| `packages/adapters/local/src/fs.ts`       | `nodeFileSystem`                                                                                                                                             |
| `packages/adapters/local/src/runner.ts`   | `MAX_OUTPUT_CHARS`, `spawnCommandRunner`, `runCommand`                                                                                                       |
| `packages/adapters/local/src/platform.ts` | `GIT_BASH_CANDIDATES`, `cachedShell`, `gitBashPath`, `resolveShell`, `shellInvocation`                                                                       |
| `packages/adapters/local/src/index.ts`    | Package exports and `localAdapter`                                                                                                                           |

CLI:

| File                                               | Important symbols                                                                                                                      |
| -------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| `apps/cli/src/main.ts`                             | `Options`, `parseArgs`, `emit`, `buildAgent`, `ensureReader`, `canUseTui`, `tuiApprove`                                                |
| `apps/cli/src/agents.ts`                           | `Options`, `createAgentDeps`, `ReloadableAgent`, `createReloadableAgent`                                                               |
| `apps/cli/src/repl.ts`                             | `repl`, `onInterrupt`, `unquote`                                                                                                       |
| `apps/cli/src/render.ts`                           | `setReasoningVisible`, `render`, `toolLine`, `resultBlock`, `runSummary`                                                               |
| `apps/cli/src/format.ts`                           | `paint`, `dim`, `bold`, `accent`, `failure`, `terminalWidth`, `truncate`, `toolSummary`, `resultLines`, `formatTokens`, `installStyle` |
| `apps/cli/src/session.ts`                          | `Style`, `style`, `colorEnabled`, `session`                                                                                            |
| `apps/cli/src/approve.ts`                          | `Approver`, `Word`, `words`, `wordCount`, `commandPattern`, `matchesPattern`, `createApprover`                                         |
| `apps/cli/src/record.ts`                           | `createRecorder`, `replayFile`                                                                                                         |
| `apps/cli/src/resume.ts`                           | `ResumeError`, `Recording`, `readRecording`, `parseRecording`, `readCall`, `readResult`                                                |
| `apps/cli/src/doctor.ts`                           | `Check`, `DoctorReport`, `DoctorOptions`, `runDoctor`, `failedChecks`, `reportExitCode`, `formatReport`, `readFont`                    |
| `apps/cli/src/hot.ts`                              | `APPLY`, `startCliHotReload`, `installModule`, `reloadModule`                                                                          |
| `apps/cli/src/font.ts`                             | TTF font parser used by `check-font.ts (removed)`                                                                                        |
| `apps/cli/src/tui/app.ts`                          | Re-exports `startTui` and `StartTuiOptions` from `shell`                                                                               |
| `apps/cli/src/tui/shell.tsx`                       | `InkTuiOptions`, `startInkTui`, `MorseTui`, `run`, `askApproval`, `choose`                                                             |
| `apps/cli/src/tui/state.ts`                        | `TuiConfig`, `initialState`, `reduce`, `settle`, `notice`, `setComposer`, `statusLine`, `settleItems`                                  |
| `apps/cli/src/tui/env.ts`, `theme.tsx`, `types.ts` | TUI environment helpers, theme provider, and state types                                                                               |
| `apps/cli/src/tui/components/*.tsx`                | `ApprovalView`, `Chrome`, `Composer`, `Markdown`, `Spinner`, `ToolGroup`, `Transcript`                                                 |

Shared UI:

| File                        | Responsibility                                                       |
| --------------------------- | -------------------------------------------------------------------- |
| `packages/ui/src/index.ts`  | Public barrel for `@morse/ui`                                        |
| `packages/ui/src/css.ts`    | CSS helpers                                                          |
| `packages/ui/src/format.ts` | Shared formatting helpers                                            |
| `packages/ui/src/glyphs.ts` | `GLYPHS` and the glyph spec used by TUI tests and the font check     |
| `packages/ui/src/text.ts`   | `parseMarkdown` and text layout helpers                              |
| `packages/ui/src/theme.ts`  | `THEMES`, theme resolution, and terminal color tokens                |
| `packages/ui/src/tones.ts`  | Tone colors                                                          |
| `packages/ui/src/tools/`    | Tool intents, truncation, and summaries used by the renderer and TUI |

## Test coverage

26 committed test files, all using `bun:test`. Tests moved with the code into the adapter and UI packages at `e676821` and `bf075ed`.

### Core

| File                                                 | Style                                | What it actually proves                                                                                                                                                                                                                                                                                                                                                                                   |
| ---------------------------------------------------- | ------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `packages/core/src/internal/tools/tools.test.ts`     | Real integration with local adapters | Numbered `read` output, CRLF verbatim, binary refusal, paging, exact `edit` with CRLF and BOM, multi-file `write`, binary write refusal, bash exit codes, 100k output cap, abort kills child, denial never runs, read-only auto-approves, `list` does not follow junctions, cwd containment for `..`, absolute paths, and symlinks, registry derives from `TOOLS`, bad args and unknown tools are results |
| `packages/core/src/internal/agent.test.ts`           | Real local HTTP plus temp fs         | Full turn with tool call and result fed back, usage accumulation, final answer, stop on no tools, two agents keep separate providers and credentials, turn limit and context limit return non-empty text, compaction summarizes and injects the handover, abort becomes cancelled, repeated calls stop, transient errors retry, 401 retries once                                                          |
| `packages/core/src/internal/context.test.ts`         | Unit                                 | Compaction keeps newest group, returns null when all fits, never splits tool rounds, summary starts a group, `digest` includes outcomes                                                                                                                                                                                                                                                                   |
| `packages/core/src/internal/approval.test.ts`        | Unit                                 | Read-only commands pass, code-executing commands ask, chained segments checked, quoted operators not split, environment assignments skipped, redirects and substitutions ask, mutating flags on allowlisted commands ask, wrappers stripped, empty and unparseable input asks, single ampersand splits                                                                                                    |
| `packages/core/src/internal/model-selection.test.ts` | Unit                                 | Default filters review models, exact slug wins, substring resolution prefers the highest-priority general model, review-only fallback, unknown slug error, budget honours the advertised limit and the headroom fallback                                                                                                                                                                                  |
| `packages/core/src/internal/runtime.test.ts`         | Unit plus dynamic import             | Reloading instructions or a tool changes only the target runtime, tool version bumps, unknown files report nothing, test files are never reloaded                                                                                                                                                                                                                                                         |
| `packages/core/src/internal/errors.test.ts`          | Unit                                 | `MorseError` carries its kind and message; kinds cover the error model                                                                                                                                                                                                                                                                                                                                    |

### Adapters

| File                                           | Style                         | What it actually proves                                                                                                                                                                                                                                                                                                  |
| ---------------------------------------------- | ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `packages/adapters/codex/src/auth.test.ts`     | Real local HTTP and temp dirs | Usable token causes no network; refresh POST body; rotation writes back atomically preserving other keys; no rotation leaves file untouched; CAS skip; missing and malformed files produce auth errors; two concurrent callers refresh once; malformed response produces auth error. The real auth file is never touched |
| `packages/adapters/codex/src/provider.test.ts` | Real local HTTP               | 401 becomes an auth error; non-2xx becomes a provider error with status; malformed tool args become `argsError`; object args parsed; SSE folded through real `fetch`                                                                                                                                                     |
| `packages/adapters/codex/src/sse.test.ts`      | Unit                          | Pure frame parser behaviour                                                                                                                                                                                                                                                                                              |

### CLI

| File                                          | Style                    | What it actually proves                                                                                                                                                                 |
| --------------------------------------------- | ------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `apps/cli/src/agents.test.ts`                 | Unit with fake agents    | A reload builds a new agent and carries history over through `snapshot()` and `resume()`; `createAgentDeps` captures core parts so a runtime reload does not retarget an existing agent |
| `apps/cli/src/resume.test.ts`                 | Hybrid real fs and fakes | History fold, reasoning excluded, atomic tool rounds, dropped unfinished calls, error messages, `/resume` through fake `Agent` and `Interface`, quoted paths, notices                   |
| `apps/cli/src/approve.test.ts`                | Unit                     | Pattern extraction, word boundaries, chains, one-word exact match, once and always and deny, failed prompt denies, `--yes`                                                              |
| `apps/cli/src/render.test.ts`                 | Unit capturing stdout    | Tool line, result summary, failed reason, run summary on its own line, reasoning hidden by default                                                                                      |
| `apps/cli/src/format.test.ts`                 | Unit                     | `toolSummary` per tool, `resultLines` per tool, truncation, `formatTokens`                                                                                                              |
| `apps/cli/src/record.test.ts`                 | Real fs                  | Recorded events replay to the same events                                                                                                                                               |
| `apps/cli/src/hot.test.ts`                    | Unit plus dynamic import | Renderer swap preserves run state; `format.ts` swap changes the style slot; non-swappable files report restart                                                                          |
| `apps/cli/src/index.test.ts`                  | Real run                 | `createAgent` with `createAgentDeps` runs end to end against a fake Codex backend using a fake auth file and `Bun.serve`                                                                |
| `apps/cli/src/tui/state.test.ts`              | Unit                     | Reducer folds events into settled transcript items; history index resets when reasoning or exit actions run                                                                             |
| `apps/cli/src/tui/components/glyphs.test.tsx` | renderToString           | Glyph spec renders as declared                                                                                                                                                          |

### Shared UI

Six test files cover CSS helpers, formatting, glyphs, text and markdown parsing, theme tokens, and tool summaries under `packages/ui/src/`.

### Coverage gaps

No direct tests for `packages/adapters/local/src/fs.ts` or `runner.ts`, beyond their use through `tools.test.ts`. No tests for `main.ts`, `session.ts` defaults, `tui/shell.tsx`, or the approval bridge in `main.ts`. `parseArgs` has direct tests in `apps/cli/src/args.test.ts`, `platform.ts` in `packages/adapters/local/src/platform.test.ts`, `doctor.ts` in `apps/cli/src/doctor.test.ts`, and approval behavior in `apps/cli/src/approval-bridge.test.ts`. `font.ts` is checked by a manual script.

Other weaknesses that remain:

- Some test fixtures still carry platform-specific shell commands, but `tools.test.ts` now selects commands from the resolved shell and the Windows abort path kills the process tree.
- `cli/hot.test.ts` restores `session.turns` and `session.atLineStart` in `finally`.
- `record.test.ts` closes the recorder explicitly.
- The three `verify-*.ts` live probes resolve the model from `MORSE_MODEL` when set, falling back to the catalog default.

The earlier misleading `approval.test.ts` title is fixed. The test now asserts that `git status` asks while `ls -la` does not.

### Manual scripts

| Script                        | Behaviour                                                                                                                                      | Wiring                                  |
| ----------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------- |
| `verify-auth.ts (removed)`      | Real token acquisition, catalog fetch, prints presence, model fields, default model, context budget, and an instruction preview. No assertions | Documented in README                    |
| `verify-turn.ts (removed)`      | One live streamed turn, prints text, calls, continuation, and usage                                                                            | Manual; not in `package.json` or README |
| `verify-tool-call.ts (removed)` | Two live turns with a fake `list_files` tool; exits 0 with "cannot be proved this run" if no call occurs                                       | Manual; undocumented                    |
| `verify-reasoning.ts (removed)` | One high-effort turn; dumps continuation item types and compares `encodeHistory` variants                                                      | Manual; undocumented                    |
| `scripts/check-size.ts`       | Fails on staged source files over 50 KB                                                                                                        | `lefthook.yml` pre-commit               |
| `scripts/check-boundaries.ts` | Fails when a package imports outside its allowed layer                                                                                         | `lefthook.yml` and CI                   |
| `check-font.ts (removed)`       | Parses TTF `name` and `cmap`; checks every glyph in `GLYPHS` from `@morse/ui`                                                                  | README Font section                     |

## Documentation drift

| Topic              | Doc says                                                                                                                 | Code does                                                                                                                                                                            |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Compaction         | `docs/design.md` describes summarising compaction with a fallback to truncation                                          | `packages/core/src/internal/agent.ts` (`summarize`) matches the description. This audit finding is now closed                                                                        |
| Interactive UI     | README describes the Ink TUI as the default interactive path                                                             | `apps/cli/src/main.ts` selects the TUI for interactive TTYs. `--classic` keeps the append-only renderer                                                                              |
| Provider injection | `docs/design.md` records the reversal of the original rejection                                                          | `Deps.model` carries a `ModelProvider`. Codex is the fallback adapter, and connect can supply one `model`, `credentials`, and `models` set through `RemoteDeps`                      |
| `morse --doctor`   | `docs/architecture-audit.md` said `doctor.ts` had no `--doctor` flag in `main.ts`                                        | `apps/cli/src/main.ts` parses and runs `--doctor`. This audit finding is now closed                                                                                                  |
| Module map         | `docs/design.md` once placed `provider.ts`, `sse.ts`, `auth.ts`, `models.ts`, and `platform.ts` under `core/internal/`   | Those files now live under `packages/adapters/codex/` and `packages/adapters/local/`; `core/internal/hot.ts` is deleted. This audit finding is now closed                            |
| Tool count         | `docs/design.md` used to say "four Windows-correct tools" in the rationale and "four different tools" in the probe notes | Five tools are registered. `write` landed at `cd0b8d0`. This audit finding is now closed                                                                                             |
| Headless server    | Older `docs/server.md` called the server a plan                                                                          | `apps/server/` is committed at HEAD `6a732c2`. `createMorseServer` serves the routes in `docs/server.md`, and `index.test.ts` covers restore and delete                              |
| Open questions     | `docs/design.md` still lists default model, refresh rotation, and reasoning replay as open                               | Default model selection uses catalog priority with review models filtered. `auth.test.ts` covers rotation. Reasoning replay is carried in history but not reconstructed by `/resume` |

## Security evidence (no values exposed)

- `packages/core/src/internal/instructions.ts` still tells the model "Nothing is sandboxed" and "Stay inside the working directory unless the user asks otherwise." The second line is advisory only.
- `packages/core/src/internal/tools/paths.ts` (`resolveInside`) enforces lexical and realpath containment. Absolute paths, `..` escapes, broken links out of cwd, and real links out of cwd are rejected. `tools.test.ts` covers all four cases.
- `packages/core/src/internal/approval.ts` now denies by default. `READ_ONLY_COMMANDS` still includes `sed`, `awk`, `find`, `jq`, and `tree`, while `env` sits in `WRAPPER_COMMANDS`. `MUTATING_COMMANDS`, `WRAPPER_COMMANDS`, `MUTATING_FLAGS`, redirect detection, and substitution detection close the earlier bypasses. `approval.test.ts` covers `sed -i`, `find -delete`, `env rm -rf`, and `awk â€¦ > file`.
- `packages/core/src/internal/tools/bash.ts` no longer spawns anything. It calls `ctx.runner.run`. The spawn call lives in `packages/adapters/local/src/runner.ts` and still uses an argument array with no `shell: true`. The chosen shell still interprets the command string.
- `packages/adapters/codex/src/auth.ts` writes to `${authFile}.morse.tmp` then renames, and writes only when the on-disk refresh token still matches the one used. No token values appear in logs or errors.
- `apps/cli/src/doctor.ts` measures tokens without showing them and does not read the account id.
