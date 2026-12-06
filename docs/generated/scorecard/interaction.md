# Upgrade scorecard: interaction

30 new, 30 baseline of 30 target patches.

| ID  | Patch                                                                  | Evidence                                                | Status   |
| --- | ---------------------------------------------------------------------- | ------------------------------------------------------- | -------- |
| D01 | ctrl+a beginning of line                                               | `apps/cli/src/tui/input/edits.ts`                       | baseline |
| D02 | ctrl+e end of line                                                     | `apps/cli/src/tui/input/edits.ts`                       | baseline |
| D03 | ctrl+k kill to end                                                     | `apps/cli/src/tui/input/edits.ts`                       | baseline |
| D04 | unicode-safe backspace                                                 | `apps/cli/src/tui/input/edits.ts`                       | baseline |
| D05 | home and end keys                                                      | `apps/cli/src/tui/input/keys.ts`                        | baseline |
| D06 | left and right caret movement                                          | `apps/cli/src/tui/input/keys.ts`                        | baseline |
| D07 | up and down history                                                    | `apps/cli/src/tui/input/history.ts`                     | baseline |
| D08 | history index reset on toggle                                          | `apps/cli/src/tui/state/state.ts`                       | baseline |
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
| D23 | connect chatgpt login flow                                             | `apps/cli/src/tui/shell/index.ts`                       | baseline |
| D24 | provider list navigation                                               | `apps/cli/src/tui/connect-input.ts`                     | baseline |
| D25 | key selection and removal                                              | `apps/cli/src/tui/shell/index.ts`                       | baseline |
| D26 | credential export and import                                           | `apps/cli/src/tui/shell/index.ts`                       | baseline |
| D27 | model menu selection                                                   | `apps/cli/src/tui/shell/index.ts`                       | baseline |
| D28 | variant and effort menu                                                | `apps/cli/src/tui/shell/index.ts`                       | baseline |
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
