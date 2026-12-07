# test-harness

This folder holds harness scripts for TUI checks.
These files drive the real TUI or verify a render layer.
They are scripts, not `bun test` files.
Run each file with `bun` directly.

## Start here

| File                            | Owns                                        |
| ------------------------------- | ------------------------------------------- |
| `verify-tui.tsx`                | Driven TUI probes over a fake terminal      |
| `verify-theme.ts`               | Theme rendering checks                      |
| `verify-render-layer.ts`        | Render layer checks                         |
| `verify-markdown-streaming.tsx` | Streaming vs one-shot markdown match checks |

## Rules that matter here

A harness script exits nonzero on failure.
Read the top of the file before you run it.
Some checks print screens for eyeball comparison.
Printed output is evidence only when the exit code is zero.

The interface gate is `bun scripts/verify-interface.ts`.
It replays Ink output onto a screen grid.
Use it after layout, status bar, or transcript changes.

Layout bugs need narrow terminal checks.
Test at 80 columns and at 60 columns.
The path must stay readable at 60 columns.

## Run

```
bun apps/cli/src/tui/test-harness/verify-tui.tsx
bun apps/cli/src/tui/test-harness/verify-markdown-streaming.tsx
bun scripts/verify-interface.ts
bun run check
```
