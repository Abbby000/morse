# Upgrade scorecard: rendering

30 new, 30 baseline of 30 target patches.

| ID  | Patch                                                              | Evidence                                                                                                             | Status   |
| --- | ------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------- | -------- |
| R01 | ANSI screen grid replay                                            | `apps/cli/src/tui/terminal/screen.ts::createScreen`                                                                  | baseline |
| R02 | alternate screen buffer                                            | `apps/cli/src/tui/shell/index.ts`                                                                                    | baseline |
| R03 | status bar single source                                           | `apps/cli/src/tui/components/chrome.tsx`                                                                             | baseline |
| R04 | path budget at narrow width                                        | `apps/cli/src/tui/components/chrome.tsx`                                                                             | baseline |
| R05 | context meter only above zero                                      | `apps/cli/src/tui/components/chrome.tsx`                                                                             | baseline |
| R06 | phase indicator                                                    | `apps/cli/src/tui/components/phase.tsx`                                                                              | baseline |
| R07 | spinner                                                            | `apps/cli/src/tui/components/spinner.tsx`                                                                            | baseline |
| R08 | run summary text                                                   | `apps/cli/src/tui/state/state.ts`                                                                                    | baseline |
| R09 | transcript gutter                                                  | `apps/cli/src/tui/components/transcript.tsx`                                                                         | baseline |
| R10 | multiline notice gutter                                            | `apps/cli/src/tui/components/chrome.tsx`                                                                             | baseline |
| R11 | run status outside transcript                                      | `apps/cli/src/tui/shell/index.ts`                                                                                    | baseline |
| R12 | composer pinned to bottom                                          | `apps/cli/src/tui/shell/index.ts`                                                                                    | baseline |
| R13 | transcript overflow hidden                                         | `apps/cli/src/tui/shell/index.ts`                                                                                    | baseline |
| R14 | flex shrink layout                                                 | `apps/cli/src/tui/shell/index.ts`                                                                                    | baseline |
| R15 | markdown blocks                                                    | `apps/cli/src/tui/components/markdown.tsx`                                                                           | baseline |
| R16 | markdown streaming probe                                           | `apps/cli/src/tui/test-harness/verify-markdown-streaming.tsx`                                                        | baseline |
| R17 | glyph specification test                                           | `apps/cli/src/tui/components/glyphs.test.tsx`                                                                        | baseline |
| R18 | tool group summary                                                 | `apps/cli/src/tui/components/tool-group.tsx`                                                                         | baseline |
| R19 | approval view                                                      | `apps/cli/src/tui/components/approval.tsx`                                                                           | baseline |
| R20 | connect overlay                                                    | `apps/cli/src/tui/components/connect.tsx`                                                                            | baseline |
| R21 | help row alignment                                                 | `apps/cli/src/tui/command-help.ts`                                                                                   | baseline |
| R22 | theme tokens                                                       | `packages/ui/src/theme/theme.ts`                                                                                     | baseline |
| R23 | text truncation                                                    | `packages/ui/src/layout/text.ts`                                                                                     | baseline |
| R24 | token formatting                                                   | `packages/ui/src/layout/format.ts`                                                                                   | baseline |
| R25 | tool summary formatting                                            | `packages/ui/src/tools/index.ts`                                                                                     | baseline |
| R26 | CSS style mapping                                                  | `packages/ui/src/theme/css.ts`                                                                                       | baseline |
| R27 | classic exhaustive renderer                                        | `apps/cli/src/classic/render.ts`                                                                                     | baseline |
| R28 | NO_COLOR support                                                   | `apps/cli/src/classic/render.ts`                                                                                     | baseline |
| R29 | width guard                                                        | `apps/cli/src/classic/format.ts`                                                                                     | baseline |
| R30 | font check                                                         | `check-font.ts (removed)`                                                                                              | baseline |
| R31 | narrow composer keeps the insertion point visible                  | `apps/cli/src/tui/composer-view.ts::windowLine`                                                                      | done     |
| R32 | ESC[J erases by parameter instead of clearing everything           | `apps/cli/src/tui/terminal/screen.ts::createScreen`                                                                  | done     |
| R35 | ESC[G clamps out-of-range columns to the grid                      | `apps/cli/src/tui/terminal/screen.ts::createScreen`                                                                  | done     |
| R36 | ESC[1K includes the cursor cell and ESC[2K clears the row          | `apps/cli/src/tui/terminal/screen.ts::createScreen`                                                                  | done     |
| R34 | markdown tables fit the terminal width and clip long cells         | `apps/cli/src/tui/components/table-width.ts::fitColumnWidths`                                                        | done     |
| R37 | formatDuration switches to hours for long runs                     | `packages/ui/src/layout/format.ts::formatDuration`                                                                   | done     |
| R38 | token column formatter never emits a negative pad                  | `packages/ui/src/layout/format.ts::formatTokenColumn`                                                                | done     |
| R39 | glyph width counts combining marks as zero cells                   | `packages/ui/src/theme/glyphs.ts::glyphWidth`                                                                        | done     |
| R40 | sync markers split across writes never leak into a frame           | `apps/cli/src/tui/terminal/terminal.ts::withoutSynchronizedOutput`                                                   | done     |
| R41 | OSC 8 parsing ignores malformed links                              | `apps/cli/src/tui/terminal/osc.ts::parseHyperlinks`                                                                  | done     |
| R42 | pure truncation respects display width                             | `packages/ui/src/layout/format.ts::truncateToWidth`                                                                  | done     |
| R43 | reference definition after a link renders the label once           | `packages/ui/src/markdown/references.ts::extractRefDefs`                                                             | done     |
| R44 | empty tool args render without a placeholder                       | `apps/cli/src/tui/components/improvements.test.tsx::empty-arg call renders its name without an argument placeholder` | done     |
| R45 | failed tool result lines carry the failure glyph                   | `apps/cli/src/tui/components/improvements.test.tsx::failed tool result line carries the failure glyph`               | done     |
| R46 | long status paths truncate from the left                           | `apps/cli/src/tui/components/chrome.tsx::truncateLeft`                                                               | done     |
| R47 | cancelled phase label uses the failure glyph                       | `apps/cli/src/tui/components/phase.tsx::PhaseIndicator`                                                              | done     |
| R48 | idle spinner never advances through frames                         | `apps/cli/src/tui/components/spinner.tsx::spinnerGlyph`                                                              | done     |
| R49 | ESC[H with missing parameters homes the cursor                     | `apps/cli/src/tui/terminal/screen.ts::createScreen`                                                                  | done     |
| R50 | run summary prints compact output tokens                           | `apps/cli/src/tui/components/transcript.tsx::RunSummaryLine`                                                         | done     |
| R51 | fenced code drops trailing blank lines                             | `packages/ui/src/markdown/block.ts::parseMarkdown`                                                                   | done     |
| R52 | group headline clips with one ellipsis                             | `packages/ui/src/tools/groups.ts::groupHeadline`                                                                     | done     |
| R53 | status bar dashes zero tokens                                      | `apps/cli/src/tui/components/chrome.tsx::StatusBar`                                                                  | done     |
| R54 | transcript capacity reserves the active phase row                  | `apps/cli/src/tui/terminal/viewport.ts::transcriptCapacity`                                                          | done     |
| R55 | truncation measures cells instead of code units                    | `packages/ui/src/layout/format.ts::truncate`                                                                         | done     |
| R56 | regression test locks CSI A/B clamping                             | `apps/cli/src/tui/terminal/screen.ts::createScreen`                                                                  | done     |
| R57 | regression test locks CSI C/D clamping                             | `apps/cli/src/tui/terminal/screen.ts::createScreen`                                                                  | done     |
| R58 | regression test locks wrapping on a one-row grid                   | `apps/cli/src/tui/terminal/screen.ts::createScreen`                                                                  | done     |
| R59 | regression test locks hidden reasoning rendering                   | `apps/cli/src/tui/components/transcript.tsx::TranscriptItemView`                                                     | done     |
| R60 | regression test locks narrow horizontal rules                      | `apps/cli/src/tui/components/markdown.tsx::BlockView`                                                                | done     |
| R33 | wide glyphs occupy two screen cells without shifting later columns | `apps/cli/src/tui/terminal/screen.ts::cellWidth`                                                                     | done     |
