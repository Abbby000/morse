---
name: morse-cli
description: Use when you change CLI flags, entry points, deps composition, hot reload, the classic session or renderer, approvals UI, doctor, recording, or any Ink TUI state, input, shell, component, terminal, or slash command code in apps/cli.
---

# morse CLI

Read `apps/cli/README.md` first.
Read the README in the TUI subfolder you will edit.
Args live in `src/args.ts`.
Usage text lives in `src/usage.ts`.
Keep both in sync.
Tests pin the flag list in `usage.test.ts` and `args.test.ts`.

## Entry and modes

`src/main.ts` picks one of four paths.

1. A one-shot task from positional words or `--prompt-file`.
2. The Ink TUI in a TTY with no task and no `--classic`.
3. The classic session in a TTY with `--classic`.
4. Headless style output for non-TTY runs.

Short-circuit flags exit before an agent starts.
They are `--models`, `--print-model`, `--list-tools`, `--dry-run`, `--doctor`, `--help`, and `--version`.
Unknown long flags collect in `unknownFlags`.
The entry prints usage and fails.
An unknown flag never reaches the model.

`--max-turns` must be a positive integer.
`--theme` accepts dark, light, or auto only.
Value flags accept `--flag value` and `--flag=value`.
A following flag where a value belongs is an error.
Short value flags are `-m`, `-t`, `-o`, `-p`, and `-s`.
Short bool flags include `-h`, `-v`, `-V`, `-d`, `-y`, `-a`, `-r`, `-w`, `-c`.

## Deps composition

`createAgentDeps` in `src/agents.ts` builds one `Deps` value.
Remote slots come from connect when configured.
Without connect, model and catalog come from the Codex adapter.
Credentials come from connect or from a Codex token source.
Tools default to a copy of `runtime.tools`.
Sandbox and capabilities come from `composeCli` in `src/compose.ts`.
Instructions come from the runtime.
World model defaults to a fresh `createWorldModel()`.

Trap.
Tools are copied per agent build with `[...runtime.tools]`.
That copy is load-bearing.
Hot reload swaps runtime tools.
A live agent keeps its captured list until the host rebuilds it.

## Reloadable agent

`createReloadableAgent(build)` wraps one agent.
`reload()` only sets a pending flag.
The swap runs between turns.
It calls `snapshot()` on the current agent.
It builds a fresh agent.
It calls `resume(history)` on the new agent.
A run in flight blocks the swap.
Second concurrent runs throw.
That guard mirrors the core kernel guard.

Renderer hot reload lives in `src/hot.ts`.
It swaps view modules.
Run state stays in the session module.
Renderer changes affect later lines only.

## Classic session

`src/repl.ts` owns the classic loop.
`src/render.ts` paints events as an append-only transcript.
The event switch is exhaustive.
A new `AgentEvent` type is a compile error there.
Fix the switch in the same change.

Classic slash commands are `/reset`, `/resume <file>`, `/help`, and `/exit`.
Unknown slash lines print a hint.
They never reach the model.

Classic tool lines show marker, tool name, and one argument.
Summary lines sit below.
Long summaries cut at eight lines.
Reasoning shows only with `--reasoning`.
`NO_COLOR` disables color.
Manual approval asks through `src/approve.ts`.
Session memory matches a command pattern such as `bun test`.

## TUI structure

State lives in `src/tui/state`.
The reducer is pure.
Effects describe side work for the shell.
Input lives in `src/tui/input`.
Keys become intents there.
Shell wiring lives in `src/tui/shell`.
`use-run.ts` folds agent events into state.
Components in `src/tui/components` only paint.

Flow for a prompt.

1. Input captures the text.
2. Shell starts the run through the reloadable agent.
3. Core emits events.
4. `use-run.ts` folds events through the reducer.
5. Components paint transcript, composer, and status bar.

If the phase spinner is missing, check in this order.
State run phase and start time.
Shell passes them to the composer.
Composer renders the phase component.
Do not debug paint first.

## Slash commands

Definitions live in `src/tui/command-help.ts`.
Behavior lives in `src/tui/input/commands.ts`.
Menu behavior lives in `src/tui/input/slash.ts`.

Commands are reset, help, status, theme, models, variants, connect, keys, compact, resume, and exit.
Aliases are usage and context for status, model for models, thinking for variants, provider for connect, quit for exit, and clear for reset.

Rules.

- Typing `/` opens the dropdown above the status bar.
- The dropdown hides the repeated slash draft row.
- Arrow keys move.
- Tab inserts.
- Enter runs a leaf or opens a submenu.
- Escape closes.
- Unknown slash lines report in the TUI.
  They never reach the model.
- Successful model and theme picks update state and reload the agent.
  They add no chat line.

`/theme auto` reads terminal background by OSC query.
Light terminals get the light palette.
The light background is white ash `#f4f3ef` across Ink, CSS, and raw 256-color output.
`/compact` only reports context use.
Compaction runs automatically at the model limit.
Do not add a manual compact action without core support.

## Approvals in the TUI

Core decides whether to ask.
The CLI owns the human prompt.
Classic and TUI share one session pattern set from `main.ts`.
The TUI coordinator keys pending requests by id.
Variants of an allowed pattern do not prompt again.

Approval UI must not sink under streaming output.
A buried prompt is a failed prompt.
Keep the approval view tied to the pending request state.

## Layout traps

The status bar is the single source for path, model, tokens, and context.
Do not repeat those facts in a header.
The welcome block describes the tool.
Shortcuts live in the status bar and `/keys`.

At 0 percent context, the meter hides.
Above 0, the meter shows.
At 60 columns, the path keeps a readable budget.
Test idle, running, completed, and narrow frames after layout changes.

Tool and assistant blocks use a two-column gutter.
Multi-line notices share the gutter with no marker.
Single-line warnings keep the `!` marker.

## Doctor, record, and session files

`src/doctor.ts` reports auth and setup health.
It must not print token values.
`src/record.ts` writes JSONL events.
`src/resume.ts` folds a recording into history.
That fold is lossy.
It drops continuations, summaries, and unfinished calls.
`src/session-file.ts` wires checkpoint files for `--session`.
Checkpoints are the lossless path.

## Tests to run

```
bun test apps/cli/src/args.test.ts apps/cli/src/usage.test.ts
bun test apps/cli/src/tui/input
bun test apps/cli/src/tui/state
bun test apps/cli/src/tui/components
bun test apps/cli
bun verify-interface.ts (removed)
bun run check
bun run boundaries
```

TUI paint changes need the interface script.
That script replays Ink output on a screen grid.
It checks ordering, duplication, progress, summaries, indentation, narrow fit, approvals, recovery, and help alignment.
