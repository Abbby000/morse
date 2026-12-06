# Upgrade scorecard: interface

30 new, 30 baseline of 30 target patches.

| ID  | Patch                                                                    | Evidence                                             | Status   |
| --- | ------------------------------------------------------------------------ | ---------------------------------------------------- | -------- |
| I01 | --model substring flag                                                   | `apps/cli/src/args.ts::parseArgs`                    | baseline |
| I02 | --think effort flag                                                      | `apps/cli/src/args.ts::parseArgs`                    | baseline |
| I03 | --theme dark light auto flag                                             | `apps/cli/src/args.ts::parseArgs`                    | baseline |
| I04 | --yes auto approval flag                                                 | `apps/cli/src/approve.ts`                            | baseline |
| I05 | --reasoning reveals model thoughts                                       | `apps/cli/src/classic/render.ts`                     | baseline |
| I06 | --classic append-only renderer                                           | `apps/cli/src/main.ts`                               | baseline |
| I07 | --no-alt-screen keeps scrollback                                         | `apps/cli/src/tui/shell/index.ts`                    | baseline |
| I08 | --record and --replay JSONL                                              | `apps/cli/src/classic/record.ts`                     | baseline |
| I09 | --session checkpoint file                                                | `apps/cli/src/main.ts`                               | baseline |
| I10 | --doctor setup report                                                    | `apps/cli/src/doctor.ts::runDoctor`                  | baseline |
| I11 | --models catalog dump                                                    | `apps/cli/src/main.ts`                               | baseline |
| I12 | /help command list                                                       | `apps/cli/src/tui/command-help.ts`                   | baseline |
| I13 | /reset clears conversation                                               | `apps/cli/src/tui/input/commands.ts`                 | baseline |
| I14 | /exit leaves the session                                                 | `apps/cli/src/tui/input/commands.ts`                 | baseline |
| I15 | /status all session usage context                                        | `apps/cli/src/tui/state/state.ts`                    | baseline |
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
