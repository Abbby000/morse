# input

This folder owns keyboard input for the TUI.
It owns key intents, composer edits, input history, type-ahead, slash menus, and slash command handling.
It turns raw key events into state intents.
It never calls the model directly.

## Start here

| File          | Owns                                   |
| ------------- | -------------------------------------- |
| `keys.ts`     | Key event to intent mapping            |
| `edits.ts`    | Composer text edits                    |
| `history.ts`  | Input history                          |
| `index.ts`    | Input entry and wiring                 |
| `commands.ts` | `applyCommand`, slash command dispatch |
| `slash.ts`    | Slash dropdown behavior                |

Slash command definitions live in `../command-help.ts`.
That file owns names, usage strings, summaries, subcommands, and aliases.
This folder owns behavior when a command runs.

## Rules that matter here

A leading `/` opens the dropdown.
Arrow keys move the selection.
Tab inserts the highlighted command.
Enter runs a leaf command or opens a submenu.
Escape closes the list.

An unknown slash command is reported in the TUI.
It never reaches the model.
Add new commands to `../command-help.ts` first.
Then handle them in `commands.ts`.
Then test in `commands.test.ts`.

`/usage` and `/context` are aliases of `/status`.
`/model` aliases `/models`.
`/thinking` aliases `/variants`.
`/provider` aliases `/connect`.
`/quit` aliases `/exit`.
`/clear` aliases `/reset`.

## Tests

```
bun test apps/cli/src/tui/input
bun run check
```

Key files are `input.test.ts`, `commands.test.ts`, `slash.test.ts`, and `aliases.test.ts`.
