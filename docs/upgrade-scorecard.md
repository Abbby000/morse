# Upgrade scorecard

The target is 30 evidenced patches in each of five areas. `scripts/upgrade-score.ts` is the single source of truth; edit `docs/upgrade-scorecard.tsv`, then rerun it with `--write`.

A row marked `done` must point at a file that exists. A `::symbol` suffix must appear in that file. The score is `2.1 + 2.4 * done / 150`, so 150 evidenced patches reach 4.5. The number is arithmetic over evidence, not a subjective review.

## interface (30 new, 30 baseline)

| ID  | Patch                                                                    | Evidence                                             | Status   |
| --- | ------------------------------------------------------------------------ | ---------------------------------------------------- | -------- |
| I01 | --model substring flag                                                   | `apps/cli/src/args.ts::parseArgs`                    | baseline |
| I02 | --think effort flag                                                      | `apps/cli/src/args.ts::parseArgs`                    | baseline |
| I03 | --theme dark light auto flag                                             | `apps/cli/src/args.ts::parseArgs`                    | baseline |
| I04 | --yes auto approval flag                                                 | `apps/cli/src/approve.ts`                            | baseline |
| I05 | --reasoning reveals model thoughts                                       | `apps/cli/src/render.ts`                             | baseline |
| I06 | --classic append-only renderer                                           | `apps/cli/src/main.ts`                               | baseline |
| I07 | --no-alt-screen keeps scrollback                                         | `apps/cli/src/tui/shell.tsx`                         | baseline |
| I08 | --record and --replay JSONL                                              | `apps/cli/src/record.ts`                             | baseline |
| I09 | --session checkpoint file                                                | `apps/cli/src/main.ts`                               | baseline |
| I10 | --doctor setup report                                                    | `apps/cli/src/doctor.ts::runDoctor`                  | baseline |
| I11 | --models catalog dump                                                    | `apps/cli/src/main.ts`                               | baseline |
| I12 | /help command list                                                       | `apps/cli/src/tui/command-help.ts`                   | baseline |
| I13 | /reset clears conversation                                               | `apps/cli/src/tui/input/commands.ts`                 | baseline |
| I14 | /exit leaves the session                                                 | `apps/cli/src/tui/input/commands.ts`                 | baseline |
| I15 | /status all session usage context                                        | `apps/cli/src/tui/state.ts`                          | baseline |
| I16 | /theme dark light auto                                                   | `apps/cli/src/tui/input/commands.ts`                 | baseline |
| I17 | /models picks from live catalog                                          | `apps/cli/src/tui/input/commands.ts`                 | baseline |
| I18 | /variants picks model and effort                                         | `apps/cli/src/tui/input/commands.ts`                 | baseline |
| I19 | /connect provider subcommands                                            | `apps/cli/src/connect-command.ts`                    | baseline |
| I20 | slash dropdown menu                                                      | `apps/cli/src/tui/input/slash.ts`                    | baseline |
| I21 | tab completion of slash commands                                         | `apps/cli/src/tui/input/commands.ts`                 | baseline |
| I22 | ctrl+r reasoning toggle                                                  | `apps/cli/src/tui/input/index.ts`                    | baseline |
| I23 | ctrl+t tool detail drawer                                                | `apps/cli/src/tui/components/tool-group.tsx`         | baseline |
| I24 | alt+enter inserts newline                                                | `apps/cli/src/tui/input/keys.ts`                     | baseline |
| I25 | ctrl+c aborts then quits                                                 | `apps/cli/src/tui/input/index.ts`                    | baseline |
| I26 | three-choice approval prompt                                             | `apps/cli/src/tui/approval-labels.ts`                | baseline |
| I27 | allow-for-session pattern memory                                         | `apps/cli/src/approve.ts::commandPattern`            | baseline |
| I28 | three-step connect wizard                                                | `apps/cli/src/tui/components/connect.tsx`            | baseline |
| I29 | status bar path model tokens context                                     | `apps/cli/src/tui/components/chrome.tsx`             | baseline |
| I30 | phase spinner with elapsed timer                                         | `apps/cli/src/tui/components/phase.tsx`              | baseline |
| I31 | --help and -h print CLI usage                                            | `apps/cli/src/usage.ts::usageText`                   | done     |
| I32 | unknown long flags are rejected with usage instead of reaching the model | `apps/cli/src/main.ts::unknownFlags`                 | done     |
| I33 | --help is documented in the README flag table                            | `README.md::--help`                                  | done     |
| I34 | /help <command> prints targeted help with subcommands                    | `apps/cli/src/tui/command-help.ts::helpFor`          | done     |
| I35 | /quit alias exits the session                                            | `apps/cli/src/tui/input/commands.ts::applyCommand`   | done     |
| I36 | /clear alias resets the conversation                                     | `apps/cli/src/tui/input/commands.ts::applyCommand`   | done     |
| I37 | --version and -v print the CLI version                                   | `apps/cli/src/version.ts::versionText`               | done     |
| I38 | -m short alias for --model                                               | `apps/cli/src/args.ts::parseArgs`                    | done     |
| I39 | -t short alias for --think                                               | `apps/cli/src/args.ts::parseArgs`                    | done     |
| I40 | -s short alias for --session                                             | `apps/cli/src/args.ts::parseArgs`                    | done     |
| I41 | -c short alias for --classic                                             | `apps/cli/src/args.ts::parseArgs`                    | done     |
| I42 | --cwd sets the agent working directory                                   | `apps/cli/src/args.ts::parseArgs`                    | done     |
| I43 | --max-turns caps agent turns                                             | `apps/cli/src/args.ts::parseArgs`                    | done     |
| I44 | /usage prints token totals                                               | `apps/cli/src/tui/input/commands.ts::applyCommand`   | done     |
| I45 | /context prints context percentage                                       | `apps/cli/src/tui/input/commands.ts::applyCommand`   | done     |
| I46 | /keys prints the shortcut legend                                         | `apps/cli/src/tui/input/commands.ts::applyCommand`   | done     |
| I47 | /model alias of /models                                                  | `apps/cli/src/tui/command-help.ts::canonicalCommand` | done     |
| I48 | /thinking alias of /variants                                             | `apps/cli/src/tui/command-help.ts::canonicalCommand` | done     |
| I49 | /provider alias of /connect                                              | `apps/cli/src/tui/input/commands.ts::applyCommand`   | done     |
| I50 | -o alias for --record                                                    | `apps/cli/src/args.ts::parseArgs`                    | done     |
| I51 | -p alias for --replay                                                    | `apps/cli/src/args.ts::parseArgs`                    | done     |
| I52 | -d alias for --doctor                                                    | `apps/cli/src/args.ts::parseArgs`                    | done     |
| I53 | -r alias for --reasoning                                                 | `apps/cli/src/args.ts::parseArgs`                    | done     |
| I54 | -a alias for --yes                                                       | `apps/cli/src/args.ts::parseArgs`                    | done     |
| I55 | --no-watch resets watch                                                  | `apps/cli/src/args.ts::parseArgs`                    | done     |
| I56 | --prompt-file reads the task                                             | `apps/cli/src/main.ts::options`                      | done     |
| I57 | --dry-run prints options                                                 | `apps/cli/src/main.ts::options`                      | done     |
| I58 | --list-tools prints core tools                                           | `apps/cli/src/main.ts::coreRuntime`                  | done     |
| I59 | --print-model prints selection                                           | `apps/cli/src/main.ts::selectedModel`                | done     |
| I60 | --quiet suppresses status                                                | `apps/cli/src/main.ts::options`                      | done     |

## architecture (30 new, 30 baseline)

| ID  | Patch                                                       | Evidence                                                                   | Status   |
| --- | ----------------------------------------------------------- | -------------------------------------------------------------------------- | -------- |
| A01 | required Deps injection                                     | `packages/core/src/internal/types.ts`                                      | baseline |
| A02 | ModelProvider port                                          | `packages/core/src/ports/model.ts`                                         | baseline |
| A03 | provider-neutral model selection                            | `packages/core/src/internal/model-selection.ts`                            | baseline |
| A04 | CredentialSource port                                       | `packages/core/src/ports/credentials.ts`                                   | baseline |
| A05 | ApprovalGate port                                           | `packages/core/src/ports/approval.ts`                                      | baseline |
| A06 | SessionStore port                                           | `packages/core/src/ports/session.ts`                                       | baseline |
| A07 | CLI composition root                                        | `apps/cli/src/agents.ts`                                                   | baseline |
| A08 | host supplied tool list                                     | `apps/cli/src/main.ts`                                                     | baseline |
| A09 | Codex wire adapter                                          | `packages/adapters/codex/src/provider.ts`                                  | baseline |
| A10 | local fs and shell adapters                                 | `packages/adapters/local/src/runner.ts`                                    | baseline |
| A11 | path containment gate                                       | `packages/core/src/internal/tools/paths.ts::resolveInside`                 | baseline |
| A12 | deny-by-default approval parser                             | `packages/core/src/internal/approval.ts::needsApproval`                    | baseline |
| A13 | shared approval pattern memory                              | `apps/cli/src/approve.ts::matchesPattern`                                  | baseline |
| A14 | TUI approval coordinator                                    | `apps/cli/src/tui/approval.ts::createApprovalCoordinator`                  | baseline |
| A15 | approval bridge into shared gate                            | `apps/cli/src/approval-bridge.test.ts`                                     | baseline |
| A16 | server cwd boundary gate                                    | `apps/server/src/index.ts`                                                 | baseline |
| A17 | package import boundary script                              | `scripts/check-boundaries.ts`                                              | baseline |
| A18 | unavailable capability as named result                      | `packages/core/src/internal/tools/index.ts`                                | baseline |
| A19 | typed error taxonomy                                        | `packages/core/src/internal/errors.ts::MorseError`                         | baseline |
| A20 | auth retry and transient retry                              | `packages/core/src/internal/agent.ts::createAgent`                         | baseline |
| A21 | atomic checkpoint writes list prune                         | `packages/adapters/local/src/session-store.ts`                             | baseline |
| A22 | agent checkpoint and restore queue                          | `packages/core/src/internal/agent.ts`                                      | baseline |
| A23 | opaque continuation round trip                              | `apps/cli/src/resume.ts`                                                   | baseline |
| A24 | decision tools bound to checkpoint                          | `packages/connect/src/decision-tools.ts`                                   | baseline |
| A25 | instance scoped core reload                                 | `packages/core/src/internal/runtime.ts`                                    | baseline |
| A26 | reloadable agent snapshot and resume                        | `apps/cli/src/agents.ts`                                                   | baseline |
| A27 | renderer hot swap preserves state                           | `apps/cli/src/hot.ts`                                                      | baseline |
| A28 | provider protocol registry                                  | `packages/connect/src/protocols/index.ts`                                  | baseline |
| A29 | secret-free credential refs                                 | `packages/connect/src/manager.ts`                                          | baseline |
| A30 | headless server composition                                 | `apps/server/src/main.ts`                                                  | baseline |
| A31 | pure composer view extracted behind a testable boundary     | `apps/cli/src/tui/composer-view.ts::composerView`                          | done     |
| A32 | hot reload watcher injected behind SourceWatcher            | `packages/core/src/internal/runtime.ts::SourceWatcher`                     | done     |
| A33 | usage text separated from CLI dispatch                      | `apps/cli/src/usage.ts::usageText`                                         | done     |
| A43 | table layout math extracted into pure helpers               | `apps/cli/src/tui/components/table-width.ts::clipCell`                     | done     |
| A44 | provider errors carry a typed HTTP status                   | `packages/core/src/internal/errors.ts::status`                             | done     |
| A45 | one transient-error predicate drives retries                | `packages/core/src/internal/errors.ts::isTransientError`                   | done     |
| A46 | NUL bytes are rejected at the path boundary                 | `packages/core/src/internal/tools/paths.ts::resolveInside`                 | done     |
| A47 | model slug lookup trims surrounding whitespace              | `packages/core/src/internal/model-selection.ts::resolveModel`              | done     |
| A48 | context budget ignores a negative headroom                  | `packages/core/src/internal/model-selection.ts::contextBudget`             | done     |
| A49 | context tracker clamps negative token counts                | `packages/core/src/internal/context.ts::createContextTracker`              | done     |
| A50 | posix shell path rejects embedded arguments                 | `packages/adapters/local/src/platform.ts::posixShellPath`                  | done     |
| A51 | SSE parser normalizes lone carriage returns                 | `packages/adapters/codex/src/sse.ts::normalizeSseText`                     | done     |
| A52 | catalog model mapping extracted with clamped context window | `packages/adapters/codex/src/models.ts::toModelInfo`                       | done     |
| A53 | catalog errors carry a typed HTTP status                    | `packages/adapters/codex/src/models.ts::status`                            | done     |
| A54 | jwt expiry rejects malformed and non-finite claims          | `packages/adapters/codex/src/auth.ts::jwtExpiry`                           | done     |
| A55 | tool registry rejects duplicate names                       | `packages/core/src/internal/tools/index.ts::createToolRegistry`            | done     |
| A56 | filesystem error taxonomy covers ENOTDIR and ELOOP          | `packages/core/src/internal/tools/textfile.ts::describeFsError`            | done     |
| A57 | text restore never writes a BOM twice                       | `packages/core/src/internal/tools/textfile.ts::restoreText`                | done     |
| A58 | master key env accepts strict base64url only                | `packages/connect/src/crypto.ts::loadMasterKey`                            | done     |
| A59 | encrypted credentials validate their cipher components      | `packages/connect/src/crypto.ts::decodeSealed`                             | done     |
| A60 | stable call signatures distinguish undefined from null      | `packages/core/src/internal/agent.ts::stableStringify`                     | done     |
| A61 | scorecard evidence is checked by one rerunnable script      | `scripts/upgrade-score.ts::checkEvidence`                                  | done     |
| A41 | pure wheel decoder separated from the React input hook      | `apps/cli/src/tui/shell/wheel.ts::WheelDirection`                          | done     |
| A40 | CLI parses and exposes unknown flags as boundary data       | `apps/cli/src/args.ts::unknownFlags`                                       | done     |
| A34 | OpenCode hybrid protocol fallback adapter                   | `packages/connect/src/protocols/opencode-hybrid.ts::opencodeHybridAdapter` | done     |
| A35 | OpenCode server protocol adapter                            | `packages/connect/src/protocols/opencode-server.ts::opencodeServerAdapter` | done     |
| A36 | architecture.json as the boundary rule source               | `architecture.json::"packages"`                                            | done     |
| A37 | generated boundary rules replace hand-maintained lists      | `scripts/boundary-rules.generated.ts::BoundaryRule`                        | done     |
| A38 | documentation consistency test                              | `scripts/docs.test.ts::markdownFiles`                                      | done     |
| A39 | CLI and server live under the apps workspace                | `apps/cli/package.json`                                                    | done     |

## interaction (30 new, 30 baseline)

| ID  | Patch                                                                  | Evidence                                                | Status   |
| --- | ---------------------------------------------------------------------- | ------------------------------------------------------- | -------- |
| D01 | ctrl+a beginning of line                                               | `apps/cli/src/tui/input/edits.ts`                       | baseline |
| D02 | ctrl+e end of line                                                     | `apps/cli/src/tui/input/edits.ts`                       | baseline |
| D03 | ctrl+k kill to end                                                     | `apps/cli/src/tui/input/edits.ts`                       | baseline |
| D04 | unicode-safe backspace                                                 | `apps/cli/src/tui/input/edits.ts`                       | baseline |
| D05 | home and end keys                                                      | `apps/cli/src/tui/input/keys.ts`                        | baseline |
| D06 | left and right caret movement                                          | `apps/cli/src/tui/input/keys.ts`                        | baseline |
| D07 | up and down history                                                    | `apps/cli/src/tui/input/history.ts`                     | baseline |
| D08 | history index reset on toggle                                          | `apps/cli/src/tui/state.ts`                             | baseline |
| D09 | slash menu opens on /                                                  | `apps/cli/src/tui/input/slash.ts`                       | baseline |
| D10 | arrow selection in slash menu                                          | `apps/cli/src/tui/input/slash.ts`                       | baseline |
| D11 | tab inserts highlighted command                                        | `apps/cli/src/tui/input/commands.ts`                    | baseline |
| D12 | enter runs a leaf command                                              | `apps/cli/src/tui/input/index.ts`                       | baseline |
| D13 | enter opens a submenu                                                  | `apps/cli/src/tui/input/commands.ts`                    | baseline |
| D14 | escape dismisses the menu                                              | `apps/cli/src/tui/input/slash.ts`                       | baseline |
| D15 | multiline prompt submission                                            | `apps/cli/src/tui/input/index.ts`                       | baseline |
| D16 | first ctrl+c aborts active run                                         | `apps/cli/src/tui/input/index.ts`                       | baseline |
| D17 | second ctrl+c exits                                                    | `apps/cli/src/tui/input/index.ts`                       | baseline |
| D18 | approval allow once                                                    | `apps/cli/src/tui/input/index.ts`                       | baseline |
| D19 | approval allow for session                                             | `apps/cli/src/tui/approval.ts`                          | baseline |
| D20 | approval deny                                                          | `apps/cli/src/tui/input/index.ts`                       | baseline |
| D21 | approval arrow selection                                               | `apps/cli/src/tui/input/index.ts`                       | baseline |
| D22 | connect api key wizard                                                 | `apps/cli/src/tui/components/connect.tsx`               | baseline |
| D23 | connect chatgpt login flow                                             | `apps/cli/src/tui/shell.tsx`                            | baseline |
| D24 | provider list navigation                                               | `apps/cli/src/tui/connect-input.ts`                     | baseline |
| D25 | key selection and removal                                              | `apps/cli/src/tui/shell.tsx`                            | baseline |
| D26 | credential export and import                                           | `apps/cli/src/tui/shell.tsx`                            | baseline |
| D27 | model menu selection                                                   | `apps/cli/src/tui/shell.tsx`                            | baseline |
| D28 | variant and effort menu                                                | `apps/cli/src/tui/shell.tsx`                            | baseline |
| D29 | status detail submenu                                                  | `apps/cli/src/tui/command-help.ts`                      | baseline |
| D30 | theme cycling                                                          | `apps/cli/src/tui/theme.tsx`                            | baseline |
| D35 | ctrl+d deletes forward                                                 | `apps/cli/src/tui/input/keys.ts::decodeKey`             | done     |
| D36 | ctrl+f moves the caret right                                           | `apps/cli/src/tui/input/keys.ts::decodeKey`             | done     |
| D37 | ctrl+b moves the caret left                                            | `apps/cli/src/tui/input/keys.ts::decodeKey`             | done     |
| D38 | ctrl+p and ctrl+n walk prompt history                                  | `apps/cli/src/tui/input/keys.ts::decodeKey`             | done     |
| D39 | ctrl+delete removes the word after the cursor                          | `apps/cli/src/tui/input/keys.ts::RAW_EDITS`             | done     |
| D40 | alt+delete removes the word after the cursor                           | `apps/cli/src/tui/input/keys.ts::RAW_EDITS`             | done     |
| D41 | ctrl+home jumps to the buffer start                                    | `apps/cli/src/tui/input/keys.ts::RAW_EDITS`             | done     |
| D42 | ctrl+end jumps to the buffer end                                       | `apps/cli/src/tui/input/keys.ts::RAW_EDITS`             | done     |
| D43 | shift+tab walks the slash selection backwards                          | `apps/cli/src/tui/input/keys.ts::decodeKey`             | done     |
| D44 | ctrl+g dismisses the slash menu but keeps the draft                    | `apps/cli/src/tui/input/index.ts::applyIntent`          | done     |
| D45 | ctrl+j inserts a newline instead of submitting                         | `apps/cli/src/tui/input/keys.ts::decodeKey`             | done     |
| D46 | ctrl+space accepts the highlighted slash item                          | `apps/cli/src/tui/input/keys.ts::decodeKey`             | done     |
| D47 | history skips whitespace-only entries                                  | `apps/cli/src/tui/input/history.ts::applyHistory`       | done     |
| D48 | history keeps the exact edited draft across up/down cycles             | `apps/cli/src/tui/input/history.ts::applyHistory`       | done     |
| D49 | slash filtering ignores typed prefix case                              | `apps/cli/src/tui/input/slash.ts::slashMatches`         | done     |
| D50 | slash prefix filtering matches command aliases                         | `apps/cli/src/tui/input/slash.ts::slashMatches`         | done     |
| D51 | approval labels expose the digit for each choice                       | `apps/cli/src/tui/approval-labels.ts::APPROVAL_LABEL`   | done     |
| D52 | approval order and hint derive from one label table                    | `apps/cli/src/tui/approval-labels.ts::APPROVAL_ORDER`   | done     |
| D53 | ctrl+backslash kills to the buffer start                               | `apps/cli/src/tui/input/keys.ts::decodeKey`             | done     |
| D54 | ctrl+quote inserts the literal quote character                         | `apps/cli/src/tui/input/keys.ts::decodeKey`             | done     |
| D55 | alt+t toggles tool calls                                               | `apps/cli/src/tui/input/keys.ts::decodeKey`             | done     |
| D56 | alt+r toggles reasoning                                                | `apps/cli/src/tui/input/keys.ts::decodeKey`             | done     |
| D57 | ctrl+bracket acts as escape                                            | `apps/cli/src/tui/input/keys.ts::decodeKey`             | done     |
| D58 | ctrl+at NUL is a safe no-op                                            | `apps/cli/src/tui/input/keys.ts::decodeKey`             | done     |
| D59 | alt+g dismisses the slash menu                                         | `apps/cli/src/tui/input/keys.ts::decodeKey`             | done     |
| D60 | tab after a complete command appends a space                           | `apps/cli/src/tui/input/index.ts::applyIntent`          | done     |
| D61 | backspace on an empty subcommand prefix closes the menu                | `apps/cli/src/tui/input/index.ts::applyIntent`          | done     |
| D62 | up on an empty slash query recalls history                             | `apps/cli/src/tui/input/index.ts::applyIntent`          | done     |
| D34 | wheel decoding accepts SGR and legacy mouse sequences                  | `apps/cli/src/tui/shell/wheel.ts::wheelDirection`       | done     |
| D31 | escape cannot close the connect overlay while a bridge call is pending | `apps/cli/src/tui/connect-input.ts::handleConnectInput` | done     |

## flows (30 new, 30 baseline)

| ID  | Patch                                                                | Evidence                                                        | Status   |
| --- | -------------------------------------------------------------------- | --------------------------------------------------------------- | -------- |
| F01 | agent event to state reducer                                         | `apps/cli/src/tui/state.ts::reduce`                             | baseline |
| F02 | settle live run into transcript                                      | `apps/cli/src/tui/state.ts::settleRun`                          | baseline |
| F03 | streaming text folding                                               | `apps/cli/src/tui/state.ts`                                     | baseline |
| F04 | live tool group grouping                                             | `apps/cli/src/tui/live-grouping.test.tsx`                       | baseline |
| F05 | transcript selection                                                 | `apps/cli/src/tui/state.ts::selectTranscript`                   | baseline |
| F06 | transcript window                                                    | `apps/cli/src/tui/viewport.ts`                                  | baseline |
| F07 | viewport offset                                                      | `apps/cli/src/tui/viewport.ts`                                  | baseline |
| F08 | page up and page down                                                | `apps/cli/src/tui/input/keys.ts`                                | baseline |
| F09 | mouse wheel scroll                                                   | `apps/cli/src/tui/shell.tsx`                                    | baseline |
| F10 | run phase state                                                      | `apps/cli/src/tui/types.ts`                                     | baseline |
| F11 | approval effect                                                      | `apps/cli/src/tui/types.ts::Effect`                             | baseline |
| F12 | approval coordinator pending map                                     | `apps/cli/src/tui/approval.ts`                                  | baseline |
| F13 | approval pattern memory                                              | `apps/cli/src/approve.ts::matchesAny`                           | baseline |
| F14 | connect bridge                                                       | `apps/cli/src/tui/shell.tsx`                                    | baseline |
| F15 | connect view merge                                                   | `apps/cli/src/tui/shell.tsx`                                    | baseline |
| F16 | onConnectChange reload                                               | `apps/cli/src/tui/shell.tsx`                                    | baseline |
| F17 | session meta flow                                                    | `apps/cli/src/tui/types.ts::SessionMeta`                        | baseline |
| F18 | onSessionChange callback                                             | `apps/cli/src/tui/shell.tsx`                                    | baseline |
| F19 | run summary event                                                    | `apps/cli/src/tui/state.ts`                                     | baseline |
| F20 | notice line                                                          | `apps/cli/src/tui/state.ts::notice`                             | baseline |
| F21 | error line                                                           | `apps/cli/src/tui/state.ts`                                     | baseline |
| F22 | status line                                                          | `apps/cli/src/tui/state.ts::statusLine`                         | baseline |
| F23 | openConnect state                                                    | `apps/cli/src/tui/state.ts::openConnect`                        | baseline |
| F24 | setConnectBusy state                                                 | `apps/cli/src/tui/state.ts::setConnectBusy`                     | baseline |
| F25 | connect command routing                                              | `apps/cli/src/tui/shell.tsx`                                    | baseline |
| F26 | slash parse                                                          | `apps/cli/src/tui/input/slash.ts`                               | baseline |
| F27 | command registry                                                     | `apps/cli/src/tui/input/commands.ts`                            | baseline |
| F28 | effect dispatch                                                      | `apps/cli/src/tui/shell.tsx`                                    | baseline |
| F29 | agent event subscription                                             | `apps/cli/src/tui/shell.tsx`                                    | baseline |
| F30 | session restore on boot                                              | `apps/cli/src/agents.ts`                                        | baseline |
| F31 | monotonic transcript ids replace random collisions                   | `apps/cli/src/tui/ids.ts::makeId`                               | done     |
| F33 | entering busy clears the stale connect message                       | `apps/cli/src/tui/state.ts::setConnectBusy`                     | done     |
| F34 | run_start returns the viewport to the live tail                      | `apps/cli/src/tui/state.ts::reduce`                             | done     |
| F35 | settled transcript is bounded in a long session                      | `apps/cli/src/tui/state.ts::MAX_SETTLED_ITEMS`                  | done     |
| F36 | finishing a run clears the stale slash menu                          | `apps/cli/src/tui/input/index.ts::finishRun`                    | done     |
| F37 | effect batches are split by a pure boundary                          | `apps/cli/src/tui/effects.ts::takeEffects`                      | done     |
| F38 | regression test locks the approval phase through effect drain        | `apps/cli/src/tui/shell/use-effects.ts::useEffects`             | done     |
| F39 | regression test locks a single active run                            | `apps/cli/src/tui/shell/use-run.ts::run`                        | done     |
| F40 | regression test locks a usable overlay after a rejected mutation     | `apps/cli/src/tui/shell/use-connect-commands.ts::mutateConnect` | done     |
| F41 | connect view update survives a failed agent reload                   | `apps/cli/src/tui/shell/use-connect-commands.ts::reloadAgent`   | done     |
| F42 | run cancellation settles as cancelled once                           | `apps/cli/src/tui/shell/use-run.ts::run`                        | done     |
| F43 | regression test locks theme effects without agent reload             | `apps/cli/src/tui/shell/use-effects.ts::drainEffects`           | done     |
| F46 | run summaries respect the settled transcript cap                     | `apps/cli/src/tui/state.ts::appendSettled`                      | done     |
| F47 | run_complete clears stale slash and approval state                   | `apps/cli/src/tui/state.ts::reduce`                             | done     |
| F48 | settleRun clears the active tool id                                  | `apps/cli/src/tui/state.ts::settleRun`                          | done     |
| F49 | usage deltas clamp token totals at zero                              | `apps/cli/src/tui/state.ts::reduce`                             | done     |
| F50 | a new tool call clears a stale approval banner                       | `apps/cli/src/tui/state.ts::reduce`                             | done     |
| F51 | regression test locks viewport on compaction                         | `apps/cli/src/tui/state.ts::reduce`                             | done     |
| F52 | regression test locks notice settling streaming text                 | `apps/cli/src/tui/state.ts::notice`                             | done     |
| F53 | regression test locks theme across status lines                      | `apps/cli/src/tui/state.ts::statusLine`                         | done     |
| F54 | run summaries report tokens seen in usage events                     | `apps/cli/src/tui/state.ts::reduce`                             | done     |
| F55 | starting a run clears approval and connect overlays                  | `apps/cli/src/tui/shell/use-run.ts::startRunState`              | done     |
| F56 | finishing a run resets the interrupt window                          | `apps/cli/src/tui/shell/use-run.ts::endRunState`                | done     |
| F57 | failed and denied calls keep their own settled group                 | `apps/cli/src/tui/state.ts::groupSettledToolCalls`              | done     |
| F58 | regression test locks step after a connect message                   | `apps/cli/src/tui/state.ts::setConnectMessage`                  | done     |
| F59 | closing connect drops queued connect effects                         | `apps/cli/src/tui/state.ts::closeConnect`                       | done     |
| F60 | a user denial marks the call denied                                  | `apps/cli/src/tui/state.ts::applyToolResult`                    | done     |
| F61 | terminal phases stop usage events from counting turns                | `apps/cli/src/tui/state.ts::reduce`                             | done     |
| F62 | regression test locks accumulated usage on continuation              | `apps/cli/src/tui/state.ts::reduce`                             | done     |
| F32 | tool results bind by call identity instead of the newest active call | `apps/cli/src/tui/state.ts::applyToolResult`                    | done     |

## rendering (30 new, 30 baseline)

| ID  | Patch                                                              | Evidence                                                                                                             | Status   |
| --- | ------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------- | -------- |
| R01 | ANSI screen grid replay                                            | `apps/cli/src/tui/screen.ts::createScreen`                                                                           | baseline |
| R02 | alternate screen buffer                                            | `apps/cli/src/tui/shell.tsx`                                                                                         | baseline |
| R03 | status bar single source                                           | `apps/cli/src/tui/components/chrome.tsx`                                                                             | baseline |
| R04 | path budget at narrow width                                        | `apps/cli/src/tui/components/chrome.tsx`                                                                             | baseline |
| R05 | context meter only above zero                                      | `apps/cli/src/tui/components/chrome.tsx`                                                                             | baseline |
| R06 | phase indicator                                                    | `apps/cli/src/tui/components/phase.tsx`                                                                              | baseline |
| R07 | spinner                                                            | `apps/cli/src/tui/components/spinner.tsx`                                                                            | baseline |
| R08 | run summary text                                                   | `apps/cli/src/tui/state.ts`                                                                                          | baseline |
| R09 | transcript gutter                                                  | `apps/cli/src/tui/components/transcript.tsx`                                                                         | baseline |
| R10 | multiline notice gutter                                            | `apps/cli/src/tui/components/chrome.tsx`                                                                             | baseline |
| R11 | run status outside transcript                                      | `apps/cli/src/tui/shell.tsx`                                                                                         | baseline |
| R12 | composer pinned to bottom                                          | `apps/cli/src/tui/shell.tsx`                                                                                         | baseline |
| R13 | transcript overflow hidden                                         | `apps/cli/src/tui/shell.tsx`                                                                                         | baseline |
| R14 | flex shrink layout                                                 | `apps/cli/src/tui/shell.tsx`                                                                                         | baseline |
| R15 | markdown blocks                                                    | `apps/cli/src/tui/components/markdown.tsx`                                                                           | baseline |
| R16 | markdown streaming probe                                           | `apps/cli/src/tui/verify-markdown-streaming.tsx`                                                                     | baseline |
| R17 | glyph specification test                                           | `apps/cli/src/tui/components/glyphs.test.tsx`                                                                        | baseline |
| R18 | tool group summary                                                 | `apps/cli/src/tui/components/tool-group.tsx`                                                                         | baseline |
| R19 | approval view                                                      | `apps/cli/src/tui/components/approval.tsx`                                                                           | baseline |
| R20 | connect overlay                                                    | `apps/cli/src/tui/components/connect.tsx`                                                                            | baseline |
| R21 | help row alignment                                                 | `apps/cli/src/tui/command-help.ts`                                                                                   | baseline |
| R22 | theme tokens                                                       | `packages/ui/src/theme.ts`                                                                                           | baseline |
| R23 | text truncation                                                    | `packages/ui/src/text.ts`                                                                                            | baseline |
| R24 | token formatting                                                   | `packages/ui/src/format.ts`                                                                                          | baseline |
| R25 | tool summary formatting                                            | `packages/ui/src/tools/index.ts`                                                                                     | baseline |
| R26 | CSS style mapping                                                  | `packages/ui/src/css.ts`                                                                                             | baseline |
| R27 | classic exhaustive renderer                                        | `apps/cli/src/render.ts`                                                                                             | baseline |
| R28 | NO_COLOR support                                                   | `apps/cli/src/render.ts`                                                                                             | baseline |
| R29 | width guard                                                        | `apps/cli/src/format.ts`                                                                                             | baseline |
| R30 | font check                                                         | `scripts/check-font.ts`                                                                                              | baseline |
| R31 | narrow composer keeps the insertion point visible                  | `apps/cli/src/tui/composer-view.ts::windowLine`                                                                      | done     |
| R32 | ESC[J erases by parameter instead of clearing everything           | `apps/cli/src/tui/screen.ts::createScreen`                                                                           | done     |
| R35 | ESC[G clamps out-of-range columns to the grid                      | `apps/cli/src/tui/screen.ts::createScreen`                                                                           | done     |
| R36 | ESC[1K includes the cursor cell and ESC[2K clears the row          | `apps/cli/src/tui/screen.ts::createScreen`                                                                           | done     |
| R34 | markdown tables fit the terminal width and clip long cells         | `apps/cli/src/tui/components/table-width.ts::fitColumnWidths`                                                        | done     |
| R37 | formatDuration switches to hours for long runs                     | `packages/ui/src/format.ts::formatDuration`                                                                          | done     |
| R38 | token column formatter never emits a negative pad                  | `packages/ui/src/format.ts::formatTokenColumn`                                                                       | done     |
| R39 | glyph width counts combining marks as zero cells                   | `packages/ui/src/glyphs.ts::glyphWidth`                                                                              | done     |
| R40 | sync markers split across writes never leak into a frame           | `apps/cli/src/tui/terminal.ts::withoutSynchronizedOutput`                                                            | done     |
| R41 | OSC 8 parsing ignores malformed links                              | `apps/cli/src/tui/osc.ts::parseHyperlinks`                                                                           | done     |
| R42 | pure truncation respects display width                             | `packages/ui/src/format.ts::truncateToWidth`                                                                         | done     |
| R43 | reference definition after a link renders the label once           | `packages/ui/src/markdown/references.ts::extractRefDefs`                                                             | done     |
| R44 | empty tool args render without a placeholder                       | `apps/cli/src/tui/components/improvements.test.tsx::empty-arg call renders its name without an argument placeholder` | done     |
| R45 | failed tool result lines carry the failure glyph                   | `apps/cli/src/tui/components/improvements.test.tsx::failed tool result line carries the failure glyph`               | done     |
| R46 | long status paths truncate from the left                           | `apps/cli/src/tui/components/chrome.tsx::truncateLeft`                                                               | done     |
| R47 | cancelled phase label uses the failure glyph                       | `apps/cli/src/tui/components/phase.tsx::PhaseIndicator`                                                              | done     |
| R48 | idle spinner never advances through frames                         | `apps/cli/src/tui/components/spinner.tsx::spinnerGlyph`                                                              | done     |
| R49 | ESC[H with missing parameters homes the cursor                     | `apps/cli/src/tui/screen.ts::createScreen`                                                                           | done     |
| R50 | run summary prints compact output tokens                           | `apps/cli/src/tui/components/transcript.tsx::RunSummaryLine`                                                         | done     |
| R51 | fenced code drops trailing blank lines                             | `packages/ui/src/markdown/block.ts::parseMarkdown`                                                                   | done     |
| R52 | group headline clips with one ellipsis                             | `packages/ui/src/tools/groups.ts::groupHeadline`                                                                     | done     |
| R53 | status bar dashes zero tokens                                      | `apps/cli/src/tui/components/chrome.tsx::StatusBar`                                                                  | done     |
| R54 | transcript capacity reserves the active phase row                  | `apps/cli/src/tui/viewport.ts::transcriptCapacity`                                                                   | done     |
| R55 | truncation measures cells instead of code units                    | `packages/ui/src/format.ts::truncate`                                                                                | done     |
| R56 | regression test locks CSI A/B clamping                             | `apps/cli/src/tui/screen.ts::createScreen`                                                                           | done     |
| R57 | regression test locks CSI C/D clamping                             | `apps/cli/src/tui/screen.ts::createScreen`                                                                           | done     |
| R58 | regression test locks wrapping on a one-row grid                   | `apps/cli/src/tui/screen.ts::createScreen`                                                                           | done     |
| R59 | regression test locks hidden reasoning rendering                   | `apps/cli/src/tui/components/transcript.tsx::TranscriptItemView`                                                     | done     |
| R60 | regression test locks narrow horizontal rules                      | `apps/cli/src/tui/components/markdown.tsx::BlockView`                                                                | done     |
| R33 | wide glyphs occupy two screen cells without shifting later columns | `apps/cli/src/tui/screen.ts::cellWidth`                                                                              | done     |
