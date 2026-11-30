# Upgrade scorecard

The target is 30 evidenced patches in each of five areas. `scripts/upgrade-score.ts` is the single source of truth; edit `docs/upgrade-scorecard.tsv`, then rerun it with `--write`.

A row marked `done` must point at a file that exists. A `::symbol` suffix must appear in that file. The score is `2.1 + 2.4 * done / 150`, so 150 evidenced patches reach 4.5. The number is arithmetic over evidence, not a subjective review.

## interface (3 new, 30 baseline)

| ID  | Patch                                                                    | Evidence                                     | Status   |
| --- | ------------------------------------------------------------------------ | -------------------------------------------- | -------- |
| I01 | --model substring flag                                                   | `apps/cli/src/args.ts::parseArgs`            | baseline |
| I02 | --think effort flag                                                      | `apps/cli/src/args.ts::parseArgs`            | baseline |
| I03 | --theme dark light auto flag                                             | `apps/cli/src/args.ts::parseArgs`            | baseline |
| I04 | --yes auto approval flag                                                 | `apps/cli/src/approve.ts`                    | baseline |
| I05 | --reasoning reveals model thoughts                                       | `apps/cli/src/render.ts`                     | baseline |
| I06 | --classic append-only renderer                                           | `apps/cli/src/main.ts`                       | baseline |
| I07 | --no-alt-screen keeps scrollback                                         | `apps/cli/src/tui/shell.tsx`                 | baseline |
| I08 | --record and --replay JSONL                                              | `apps/cli/src/record.ts`                     | baseline |
| I09 | --session checkpoint file                                                | `apps/cli/src/main.ts`                       | baseline |
| I10 | --doctor setup report                                                    | `apps/cli/src/doctor.ts::runDoctor`          | baseline |
| I11 | --models catalog dump                                                    | `apps/cli/src/main.ts`                       | baseline |
| I12 | /help command list                                                       | `apps/cli/src/tui/command-help.ts`           | baseline |
| I13 | /reset clears conversation                                               | `apps/cli/src/tui/input/commands.ts`         | baseline |
| I14 | /exit leaves the session                                                 | `apps/cli/src/tui/input/commands.ts`         | baseline |
| I15 | /status all session usage context                                        | `apps/cli/src/tui/state.ts`                  | baseline |
| I16 | /theme dark light auto                                                   | `apps/cli/src/tui/input/commands.ts`         | baseline |
| I17 | /models picks from live catalog                                          | `apps/cli/src/tui/input/commands.ts`         | baseline |
| I18 | /variants picks model and effort                                         | `apps/cli/src/tui/input/commands.ts`         | baseline |
| I19 | /connect provider subcommands                                            | `apps/cli/src/connect-command.ts`            | baseline |
| I20 | slash dropdown menu                                                      | `apps/cli/src/tui/input/slash.ts`            | baseline |
| I21 | tab completion of slash commands                                         | `apps/cli/src/tui/input/commands.ts`         | baseline |
| I22 | ctrl+r reasoning toggle                                                  | `apps/cli/src/tui/input/index.ts`            | baseline |
| I23 | ctrl+t tool detail drawer                                                | `apps/cli/src/tui/components/tool-group.tsx` | baseline |
| I24 | alt+enter inserts newline                                                | `apps/cli/src/tui/input/keys.ts`             | baseline |
| I25 | ctrl+c aborts then quits                                                 | `apps/cli/src/tui/input/index.ts`            | baseline |
| I26 | three-choice approval prompt                                             | `apps/cli/src/tui/approval-labels.ts`        | baseline |
| I27 | allow-for-session pattern memory                                         | `apps/cli/src/approve.ts::commandPattern`    | baseline |
| I28 | three-step connect wizard                                                | `apps/cli/src/tui/components/connect.tsx`    | baseline |
| I29 | status bar path model tokens context                                     | `apps/cli/src/tui/components/chrome.tsx`     | baseline |
| I30 | phase spinner with elapsed timer                                         | `apps/cli/src/tui/components/phase.tsx`      | baseline |
| I31 | --help and -h print CLI usage                                            | `apps/cli/src/usage.ts::usageText`           | done     |
| I32 | unknown long flags are rejected with usage instead of reaching the model | `apps/cli/src/main.ts::unknownFlags`         | done     |
| I33 | --help is documented in the README flag table                            | `README.md::--help`                          | done     |

## architecture (11 new, 30 baseline)

| ID  | Patch                                                   | Evidence                                                                   | Status   |
| --- | ------------------------------------------------------- | -------------------------------------------------------------------------- | -------- |
| A01 | required Deps injection                                 | `packages/core/src/internal/types.ts`                                      | baseline |
| A02 | ModelProvider port                                      | `packages/core/src/ports/model.ts`                                         | baseline |
| A03 | provider-neutral model selection                        | `packages/core/src/internal/model-selection.ts`                            | baseline |
| A04 | CredentialSource port                                   | `packages/core/src/ports/credentials.ts`                                   | baseline |
| A05 | ApprovalGate port                                       | `packages/core/src/ports/approval.ts`                                      | baseline |
| A06 | SessionStore port                                       | `packages/core/src/ports/session.ts`                                       | baseline |
| A07 | CLI composition root                                    | `apps/cli/src/agents.ts`                                                   | baseline |
| A08 | host supplied tool list                                 | `apps/cli/src/main.ts`                                                     | baseline |
| A09 | Codex wire adapter                                      | `packages/adapters/codex/src/provider.ts`                                  | baseline |
| A10 | local fs and shell adapters                             | `packages/adapters/local/src/runner.ts`                                    | baseline |
| A11 | path containment gate                                   | `packages/core/src/internal/tools/paths.ts::resolveInside`                 | baseline |
| A12 | deny-by-default approval parser                         | `packages/core/src/internal/approval.ts::needsApproval`                    | baseline |
| A13 | shared approval pattern memory                          | `apps/cli/src/approve.ts::matchesPattern`                                  | baseline |
| A14 | TUI approval coordinator                                | `apps/cli/src/tui/approval.ts::createApprovalCoordinator`                  | baseline |
| A15 | approval bridge into shared gate                        | `apps/cli/src/approval-bridge.test.ts`                                     | baseline |
| A16 | server cwd boundary gate                                | `apps/server/src/index.ts`                                                 | baseline |
| A17 | package import boundary script                          | `scripts/check-boundaries.ts`                                              | baseline |
| A18 | unavailable capability as named result                  | `packages/core/src/internal/tools/index.ts`                                | baseline |
| A19 | typed error taxonomy                                    | `packages/core/src/internal/errors.ts::MorseError`                         | baseline |
| A20 | auth retry and transient retry                          | `packages/core/src/internal/agent.ts::createAgent`                         | baseline |
| A21 | atomic checkpoint writes list prune                     | `packages/adapters/local/src/session-store.ts`                             | baseline |
| A22 | agent checkpoint and restore queue                      | `packages/core/src/internal/agent.ts`                                      | baseline |
| A23 | opaque continuation round trip                          | `apps/cli/src/resume.ts`                                                   | baseline |
| A24 | decision tools bound to checkpoint                      | `packages/connect/src/decision-tools.ts`                                   | baseline |
| A25 | instance scoped core reload                             | `packages/core/src/internal/runtime.ts`                                    | baseline |
| A26 | reloadable agent snapshot and resume                    | `apps/cli/src/agents.ts`                                                   | baseline |
| A27 | renderer hot swap preserves state                       | `apps/cli/src/hot.ts`                                                      | baseline |
| A28 | provider protocol registry                              | `packages/connect/src/protocols/index.ts`                                  | baseline |
| A29 | secret-free credential refs                             | `packages/connect/src/manager.ts`                                          | baseline |
| A30 | headless server composition                             | `apps/server/src/main.ts`                                                  | baseline |
| A31 | pure composer view extracted behind a testable boundary | `apps/cli/src/tui/composer-view.ts::composerView`                          | done     |
| A32 | hot reload watcher injected behind SourceWatcher        | `packages/core/src/internal/runtime.ts::SourceWatcher`                     | done     |
| A33 | usage text separated from CLI dispatch                  | `apps/cli/src/usage.ts::usageText`                                         | done     |
| A41 | pure wheel decoder separated from the React input hook  | `apps/cli/src/tui/shell/wheel.ts::WheelDirection`                          | done     |
| A40 | CLI parses and exposes unknown flags as boundary data   | `apps/cli/src/args.ts::unknownFlags`                                       | done     |
| A34 | OpenCode hybrid protocol fallback adapter               | `packages/connect/src/protocols/opencode-hybrid.ts::opencodeHybridAdapter` | done     |
| A35 | OpenCode server protocol adapter                        | `packages/connect/src/protocols/opencode-server.ts::opencodeServerAdapter` | done     |
| A36 | architecture.json as the boundary rule source           | `architecture.json::"packages"`                                            | done     |
| A37 | generated boundary rules replace hand-maintained lists  | `scripts/boundary-rules.generated.ts::BoundaryRule`                        | done     |
| A38 | documentation consistency test                          | `scripts/docs.test.ts::markdownFiles`                                      | done     |
| A39 | CLI and server live under the apps workspace            | `apps/cli/package.json`                                                    | done     |

## interaction (2 new, 30 baseline)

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
| D34 | wheel decoding accepts SGR and legacy mouse sequences                  | `apps/cli/src/tui/shell/wheel.ts::wheelDirection`       | done     |
| D31 | escape cannot close the connect overlay while a bridge call is pending | `apps/cli/src/tui/connect-input.ts::handleConnectInput` | done     |

## flows (2 new, 30 baseline)

| ID  | Patch                                                                | Evidence                                      | Status   |
| --- | -------------------------------------------------------------------- | --------------------------------------------- | -------- |
| F01 | agent event to state reducer                                         | `apps/cli/src/tui/state.ts::reduce`           | baseline |
| F02 | settle live run into transcript                                      | `apps/cli/src/tui/state.ts::settleRun`        | baseline |
| F03 | streaming text folding                                               | `apps/cli/src/tui/state.ts`                   | baseline |
| F04 | live tool group grouping                                             | `apps/cli/src/tui/live-grouping.test.tsx`     | baseline |
| F05 | transcript selection                                                 | `apps/cli/src/tui/state.ts::selectTranscript` | baseline |
| F06 | transcript window                                                    | `apps/cli/src/tui/viewport.ts`                | baseline |
| F07 | viewport offset                                                      | `apps/cli/src/tui/viewport.ts`                | baseline |
| F08 | page up and page down                                                | `apps/cli/src/tui/input/keys.ts`              | baseline |
| F09 | mouse wheel scroll                                                   | `apps/cli/src/tui/shell.tsx`                  | baseline |
| F10 | run phase state                                                      | `apps/cli/src/tui/types.ts`                   | baseline |
| F11 | approval effect                                                      | `apps/cli/src/tui/types.ts::Effect`           | baseline |
| F12 | approval coordinator pending map                                     | `apps/cli/src/tui/approval.ts`                | baseline |
| F13 | approval pattern memory                                              | `apps/cli/src/approve.ts::matchesAny`         | baseline |
| F14 | connect bridge                                                       | `apps/cli/src/tui/shell.tsx`                  | baseline |
| F15 | connect view merge                                                   | `apps/cli/src/tui/shell.tsx`                  | baseline |
| F16 | onConnectChange reload                                               | `apps/cli/src/tui/shell.tsx`                  | baseline |
| F17 | session meta flow                                                    | `apps/cli/src/tui/types.ts::SessionMeta`      | baseline |
| F18 | onSessionChange callback                                             | `apps/cli/src/tui/shell.tsx`                  | baseline |
| F19 | run summary event                                                    | `apps/cli/src/tui/state.ts`                   | baseline |
| F20 | notice line                                                          | `apps/cli/src/tui/state.ts::notice`           | baseline |
| F21 | error line                                                           | `apps/cli/src/tui/state.ts`                   | baseline |
| F22 | status line                                                          | `apps/cli/src/tui/state.ts::statusLine`       | baseline |
| F23 | openConnect state                                                    | `apps/cli/src/tui/state.ts::openConnect`      | baseline |
| F24 | setConnectBusy state                                                 | `apps/cli/src/tui/state.ts::setConnectBusy`   | baseline |
| F25 | connect command routing                                              | `apps/cli/src/tui/shell.tsx`                  | baseline |
| F26 | slash parse                                                          | `apps/cli/src/tui/input/slash.ts`             | baseline |
| F27 | command registry                                                     | `apps/cli/src/tui/input/commands.ts`          | baseline |
| F28 | effect dispatch                                                      | `apps/cli/src/tui/shell.tsx`                  | baseline |
| F29 | agent event subscription                                             | `apps/cli/src/tui/shell.tsx`                  | baseline |
| F30 | session restore on boot                                              | `apps/cli/src/agents.ts`                      | baseline |
| F31 | monotonic transcript ids replace random collisions                   | `apps/cli/src/tui/ids.ts::makeId`             | done     |
| F32 | tool results bind by call identity instead of the newest active call | `apps/cli/src/tui/state.ts::applyToolResult`  | done     |

## rendering (3 new, 30 baseline)

| ID  | Patch                                                              | Evidence                                         | Status   |
| --- | ------------------------------------------------------------------ | ------------------------------------------------ | -------- |
| R01 | ANSI screen grid replay                                            | `apps/cli/src/tui/screen.ts::createScreen`       | baseline |
| R02 | alternate screen buffer                                            | `apps/cli/src/tui/shell.tsx`                     | baseline |
| R03 | status bar single source                                           | `apps/cli/src/tui/components/chrome.tsx`         | baseline |
| R04 | path budget at narrow width                                        | `apps/cli/src/tui/components/chrome.tsx`         | baseline |
| R05 | context meter only above zero                                      | `apps/cli/src/tui/components/chrome.tsx`         | baseline |
| R06 | phase indicator                                                    | `apps/cli/src/tui/components/phase.tsx`          | baseline |
| R07 | spinner                                                            | `apps/cli/src/tui/components/spinner.tsx`        | baseline |
| R08 | run summary text                                                   | `apps/cli/src/tui/state.ts`                      | baseline |
| R09 | transcript gutter                                                  | `apps/cli/src/tui/components/transcript.tsx`     | baseline |
| R10 | multiline notice gutter                                            | `apps/cli/src/tui/components/chrome.tsx`         | baseline |
| R11 | run status outside transcript                                      | `apps/cli/src/tui/shell.tsx`                     | baseline |
| R12 | composer pinned to bottom                                          | `apps/cli/src/tui/shell.tsx`                     | baseline |
| R13 | transcript overflow hidden                                         | `apps/cli/src/tui/shell.tsx`                     | baseline |
| R14 | flex shrink layout                                                 | `apps/cli/src/tui/shell.tsx`                     | baseline |
| R15 | markdown blocks                                                    | `apps/cli/src/tui/components/markdown.tsx`       | baseline |
| R16 | markdown streaming probe                                           | `apps/cli/src/tui/verify-markdown-streaming.tsx` | baseline |
| R17 | glyph specification test                                           | `apps/cli/src/tui/components/glyphs.test.tsx`    | baseline |
| R18 | tool group summary                                                 | `apps/cli/src/tui/components/tool-group.tsx`     | baseline |
| R19 | approval view                                                      | `apps/cli/src/tui/components/approval.tsx`       | baseline |
| R20 | connect overlay                                                    | `apps/cli/src/tui/components/connect.tsx`        | baseline |
| R21 | help row alignment                                                 | `apps/cli/src/tui/command-help.ts`               | baseline |
| R22 | theme tokens                                                       | `packages/ui/src/theme.ts`                       | baseline |
| R23 | text truncation                                                    | `packages/ui/src/text.ts`                        | baseline |
| R24 | token formatting                                                   | `packages/ui/src/format.ts`                      | baseline |
| R25 | tool summary formatting                                            | `packages/ui/src/tools.ts`                       | baseline |
| R26 | CSS style mapping                                                  | `packages/ui/src/css.ts`                         | baseline |
| R27 | classic exhaustive renderer                                        | `apps/cli/src/render.ts`                         | baseline |
| R28 | NO_COLOR support                                                   | `apps/cli/src/render.ts`                         | baseline |
| R29 | width guard                                                        | `apps/cli/src/format.ts`                         | baseline |
| R30 | font check                                                         | `scripts/check-font.ts`                          | baseline |
| R31 | narrow composer keeps the insertion point visible                  | `apps/cli/src/tui/composer-view.ts::windowLine`  | done     |
| R32 | ESC[J erases by parameter instead of clearing everything           | `apps/cli/src/tui/screen.ts::createScreen`       | done     |
| R33 | wide glyphs occupy two screen cells without shifting later columns | `apps/cli/src/tui/screen.ts::cellWidth`          | done     |
