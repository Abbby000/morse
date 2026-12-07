# shell

This folder owns the live Ink view wiring.
It connects agent events to TUI state.
It owns the run hook, effect handling, connect commands, signals, and wheel input.
Pure state lives in `../state`.
Painted views live in `../components`.
This folder wires them together.

## Start here

| File                      | Owns                                                 |
| ------------------------- | ---------------------------------------------------- |
| `index.ts`                | Shell entry exports                                  |
| `bootstrap.tsx`           | Ink app bootstrap                                    |
| `shell-view.tsx`          | Top level view layout                                |
| `use-run.ts`              | Starts runs and folds events into state              |
| `use-effects.ts`          | Executes state effects such as exit and agent reload |
| `use-connect-commands.ts` | Handles `/connect` commands from the composer        |
| `signals.ts`              | Run signals such as phase and elapsed time           |
| `terminal-input.ts`       | Raw terminal input feed                              |
| `wheel.ts`                | Mouse wheel handling                                 |

## Rules that matter here

Events flow one way.
Core emits events.
`use-run.ts` folds them into state.
Components paint state.
Do not call the agent from a component.

Approval requests pause the view, not the agent loop contract.
The shell asks through the shared approval coordinator.
A denial returns to core as a tool result.

Ctrl+C handling lives here and in input.
First Ctrl+C aborts the active run.
Second Ctrl+C within one second exits.
Restore terminal state on every exit path.

## Tests

```
bun test apps/cli/src/tui/shell
bun test apps/cli/src/tui/tui.test.tsx
bun scripts/verify-interface.ts
bun run check
```
