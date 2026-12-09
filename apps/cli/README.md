# @morse/cli

The CLI is the terminal host.
It owns argument parsing, the entry point, deps composition, approvals UI, one-shot mode, and the Ink TUI.
It builds one agent per session from core and adapters.
It holds no domain rules of its own.

Read the skill in `.agents/skills/morse-cli/SKILL.md` before you change args, slash commands, TUI state, or rendering.

## Start here

| Task                    | Read first                                           |
| ----------------------- | ---------------------------------------------------- |
| Flags and task text     | `src/args.ts`, then `src/usage.ts`                   |
| Entry and mode choice   | `src/main.ts`                                        |
| Deps for one agent      | `src/agents.ts` (`createAgentDeps`)                  |
| Kernel link             | `src/kernel-link.ts` (host handler plus thin client) |
| Reload between turns    | `src/agents.ts` (`createReloadableAgent`)            |
| One-shot mode           | `src/headless.ts`, then `src/launch.ts`              |
| Approvals in terminal   | `src/approve.ts`, then `src/tui/approval.ts`         |
| Doctor check            | `src/doctor.ts`                                      |
| Record and replay       | `src/record.ts`, `src/resume.ts`                     |
| Session checkpoint file | `src/session-file.ts`                                |
| Connect command         | `src/connect-command.ts`, `src/connect/bridge.ts`    |
| Skills from disk        | `src/skills.ts`                                      |

The public entry is `src/main.ts`.
The bin name is `morse`.
Run the CLI with `bun run dev` in watch mode.
Build the binary with `bun run build`.

## TUI subfolders

Each folder under `src/tui` has its own README.

- [shell](src/tui/shell/README.md) owns the live Ink view and run wiring.
- [state](src/tui/state/README.md) owns the reducer, effects, and client state.
- [input](src/tui/input/README.md) owns keys, edits, history, and slash commands.
- [components](src/tui/components/README.md) owns painted views such as transcript and composer.
- [terminal](src/tui/terminal/README.md) owns the screen model, viewport, and size handling.
- [test-harness](src/tui/test-harness/README.md) owns fake TTY drivers for tests.

## How to change code here

Keep domain policy in core.
The CLI asks core to run.
The CLI paints events.
The CLI collects approvals from the human.
Core decides whether a command needs approval.

Add a slash command in `src/tui/command-help.ts`.
Then handle it in `src/tui/input/commands.ts`.
Then add tests in `src/tui/input/commands.test.ts`.
A slash line with no match is unknown.
It never reaches the model.

Keep one-shot and TUI approval memory in one shared set.
The set lives in the session approval wiring in `src/main.ts` and `src/approve.ts`.

## Tests

```
bun test apps/cli
bun run check
bun run boundaries
bun scripts/verify-interface.ts
```

Run the interface script when you change TUI painting.
It drives the real TUI in a fake TTY and checks what a person sees.
