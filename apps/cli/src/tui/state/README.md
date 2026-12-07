# state

This folder owns TUI state.
State is one typed value.
A reducer changes it.
Effects describe work for the shell to perform.
Components read state and paint it.
No component mutates state directly.

## Start here

| File         | Owns                                            |
| ------------ | ----------------------------------------------- |
| `state.ts`   | Initial state, reducer, status views, notices   |
| `effects.ts` | Effect types and effect helpers                 |
| `client.ts`  | Thin client state for the session protocol path |
| `debug.ts`   | Debug views of state                            |

## Rules that matter here

Change state through the reducer.
A new event kind needs a reducer case.
A new side effect needs an effect type.
The shell executes effects.
State code stays pure and testable.

Successful slash commands update state with no chat line.
Model and theme selections reload the agent through an effect.
They do not append transcript text.

Run state holds phase and start time.
The composer reads those fields to show phase and elapsed time.
If the phase spinner is missing, check the shell wiring first.
Then check component props.

## Tests

```
bun test apps/cli/src/tui/state
bun test apps/cli/src/tui/tui.test.tsx
bun run check
```
