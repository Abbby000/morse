# morse

A coding agent that runs in your terminal. It uses the OpenAI Codex backend with your existing ChatGPT login and has five tools: `read`, `edit`, `write`, `bash`, and `list`.

## Install

You need [Bun](https://bun.sh) 1.4 or newer and a Codex login. Run `codex login` once if you have not already.

Install the CLI from this repo.

```
cd apps/cli
bun link
cd ../..
bun link @morse/cli
```

That puts `morse` on your PATH through `~/.bun/bin`. The linked build runs your current source, so edits take effect without a rebuild.

## Run

```
morse "fix the failing test in src/parse.test.ts"
morse
morse --models
morse --model luna --think high "add a test for the parser"
morse --record session.jsonl "add a test for the parser"
morse --replay session.jsonl
morse --reasoning "explain this change"
```

Without a task, `morse` opens an interactive session in a TTY with the Ink-based TUI. Pass `--classic` for the append-only renderer instead. A task runs once and exits.

Flags:

| Flag                  | Meaning                                                 |
| --------------------- | ------------------------------------------------------- |
| `--model <substring>` | Pick a model from the live catalog.                     |
| `--think <level>`     | Set reasoning effort. Valid levels come from the model. |
| `--models`            | Print the catalog for your account and exit.            |
| `--reasoning`         | Show the model's reasoning.                             |
| `--record <file>`     | Write each event to a JSONL file.                       |
| `--replay <file>`     | Re-render a recording without calling the model.        |
| `--yes`               | Allow commands without asking.                          |
| `--watch`             | Swap changed code into the running session.             |
| `--classic`           | Use the append-only renderer.                           |
| `--theme <mode>`      | Start with a theme: `dark`, `light`, or `auto`.         |
| `--session <file>`    | Persist session checkpoints to a file.                  |
| `--doctor`            | Check auth and setup, then exit.                        |
| `--help`, `-h`        | Print usage and exit. Unknown long flags are rejected.  |

In the classic session, `/reset` clears the conversation, `/resume <file>` continues a recording, `/help` lists commands, and `/exit` quits. The interactive TUI supports `/reset`, `/help`, `/status [subcommand]`, `/theme [subcommand]`, `/models [model]`, `/variants [model] [variant]`, `/connect [subcommand]`, and `/exit`. Typing `/` opens a command dropdown above the status bar and hides the repeated slash draft row. Arrow keys move the selection. Tab inserts the highlighted command. Enter runs a leaf command or opens a submenu. Escape closes the list. `/theme` lists dark, light, and auto. Auto reads the terminal background color. The light palette uses a white-ash background. `/status` lists all, session, usage, and context. `/models` selects a model from the host catalog. `/variants` picks a model, then picks one of that model's thinking levels. Successful selections update the status bar and reload the agent without adding a chat line. A line that starts with `/` and matches no command is reported as unknown in both renderers, so a typo never reaches the model. The first Ctrl+C aborts the active task.

Commands on a long session are summarized when the context fills, so the agent keeps facts from earlier turns.

## Approvals

Commands that can execute code ask before they run. Read-only commands such as `ls`, `cat`, and `grep` run without asking. `bun`, `node`, `python`, `git`, and other commands ask first. Chained commands are checked segment by segment, so `ls && rm -rf dist` still asks.

You can allow a command once, allow it for the session, or deny it. Both renderers share the same session approval set. They match a command pattern such as `bun test`, so variants with different arguments do not ask again. A denial goes back to the model so it can try another approach. Use `--yes` only for runs you trust.

Nothing is sandboxed. Tools run with your own permissions.

## Development

| Command                  | Does                                                     |
| ------------------------ | -------------------------------------------------------- |
| `bun run check`          | Type-check all packages and scripts.                     |
| `bun run test`           | Run the tests.                                           |
| `bun run fmt`            | Format all files.                                        |
| `bun run dev`            | Run the CLI in watch mode.                               |
| `bun run build`          | Compile to `dist/morse.exe`.                             |
| `bun run boundaries`     | Check package import rules.                              |
| `bun run docs:check`     | Check generated files and documented script paths.       |
| `bun run dup`            | Report duplicated code.                                  |
| `bun run verify-connect` | Check connect providers, storage, models, and streaming. |
| `bun run server`         | Start the headless server.                               |

`lefthook.yml` runs the type check, tests, formatter, file-size, boundary, duplication, and generated-doc gates on every commit.

## Layout

`packages/core` (`@morse/core`) owns the agent loop, compaction, tools, and the port types. `createAgent` takes a config with required `deps`. Core holds no adapter implementations.

- `packages/adapters/codex` (`@morse/adapters-codex`) owns Codex auth, the model catalog, and the streaming provider.
- `packages/adapters/local` (`@morse/adapters-local`) owns the filesystem and shell runner.
- `packages/connect` (`@morse/connect`) owns saved connections, credential references, and the remote model catalog. `RemoteDeps` carries only `model`, `credentials`, and `models` from one connect path.
- `packages/ui` (`@morse/ui`) owns theme tokens and formatting used by both renderers.
- `apps/cli` (`@morse/cli`) builds a fresh set of deps for each agent in `agents.ts` and owns the terminal sessions and renderers.
- `apps/server` (`@morse/server`) exposes the agent loop over HTTP and SSE and restores sessions from disk.

Core's `exports` map exposes only the public API, so the CLI cannot import internals.

`docs/design.md` records the design decisions and the measurements behind them. The audit, implementation status, implementation evidence, and remediation plan are in `docs/architecture-audit.md`, `docs/implementation-status.md`, `docs/implementation-evidence.md`, and `docs/remediation-plan.md`. The headless server runs from `apps/server` and starts with `bun run server`. At HEAD `ef823b7`, the server and the `apps` layout are still uncommitted. Its design is in `docs/server.md`.
