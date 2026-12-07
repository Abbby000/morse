# terminal

This folder owns terminal size, viewport, and screen math for the TUI.
It measures content width.
It wins transcript windows.
It builds the screen model used by interface checks.
It answers terminal capability queries such as OSC background color.

## Start here

| File                   | Owns                                           |
| ---------------------- | ---------------------------------------------- |
| `terminal.ts`          | Terminal size and capability reads             |
| `viewport.ts`          | Visible window maths                           |
| `transcript-window.ts` | Which transcript rows stay visible             |
| `screen.ts`            | Screen grid model for replayed Ink output      |
| `content-width.tsx`    | Content width measurement                      |
| `sidebar-width.ts`     | Sidebar width rules                            |
| `osc.ts`               | OSC queries, such as terminal background color |

## Rules that matter here

Width is a correctness issue, not a style issue.
Emoji and CJK glyphs occupy two cells.
Measure with grapheme clusters.
Code units give wrong widths and broken layouts.

The screen model replays Ink diffs onto a grid.
Interface checks assert on that grid.
A check that passes in the model can still fail in a real terminal.
Test in the target terminal before you call TUI work done.

`/theme auto` reads the terminal background through OSC.
A light terminal gets the light palette.
A dark terminal gets the dark palette.
Keep that fallback when you touch theme code.

## Tests

```
bun test apps/cli/src/tui/terminal
bun scripts/verify-interface.ts
bun run check
```
