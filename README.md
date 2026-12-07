# morse

morse is an ontology-driven agent framework for software work in the terminal. At its center sits one deep core module. A host composes every capability the agent needs, a model provider, a filesystem, a shell runner, an approval callback, and passes them in as `deps` when it calls `createAgent`. Core then owns the conversation and holds no adapter implementations of its own.

What makes the framework ontology-driven is that the agent does not reason from the raw transcript alone. It maintains a world model of the work in progress: entities such as files, commands, and checkpoints, the relations between them, and the provenance and freshness of every fact it holds, so a stale read receipt fails honestly instead of being trusted from memory. Domain vocabulary lives in ontology packs, declared as data with entity types, relation kinds, and constraints, and packs carry no behavior of their own.

Those declarations become decisions at one point only. A constraint engine turns pack rules into verdicts for the single policy gate that runs before any tool is dispatched, trust labels keep tool output and other retrieved data from ever acting as instructions, and claims about finished work resolve only from evidence recorded in an append-only ledger. When a session grows too long, compaction shrinks the history while preserving the goal, the acceptance criteria, the plan, the entities, and the claims that are still open. In the default setup the model backend is OpenAI Codex through your existing ChatGPT login, with no extra account to set up, and connect providers can supply remote credentials instead if you'd rather use those.

The agent has six tools: `read`, `edit`, `write`, `search`, `list`, and `bash`.

## Install

You need Bun 1.4 or newer.
You also need a Codex login.
Run `codex login` once if you have not logged in yet.
Install the CLI from this repository with these commands.

```
cd apps/cli
bun link
cd ../..
bun link @morse/cli
```

The commands put `morse` on your PATH through `~/.bun/bin`.
The linked build runs your current source.
Your edits take effect without a rebuild.

## Run morse

```
morse "fix the failing test in src/parse.test.ts"
morse
morse --models
morse --model luna --think high "add a test for the parser"
morse --record session.jsonl "add a test for the parser"
morse --replay session.jsonl
morse --reasoning "explain this change"
```

Without a task, `morse` opens an interactive session in a TTY.
The session uses the Ink-based TUI.
Pass `--classic` to use the append-only renderer instead.
A task runs once and then exits.

The flag table lists each flag and what it does.

| Flag                        | Meaning                                                         |
| --------------------------- | --------------------------------------------------------------- |
| `--model <substring>`, `-m` | Pick a model from the live catalog.                             |
| `--think <level>`, `-t`     | Set the reasoning effort. Valid levels come from the model.     |
| `--models`                  | Print the catalog for your account and exit.                    |
| `--print-model`             | Print the selected model and exit.                              |
| `--list-tools`              | Print the tool names and exit.                                  |
| `--reasoning`, `-r`         | Show the model reasoning.                                       |
| `--record <file>`, `-o`     | Write each event to a JSONL file.                               |
| `--replay <file>`, `-p`     | Re-render a recording without calling the model.                |
| `--prompt-file <file>`      | Read the task from a file.                                      |
| `--dry-run`                 | Print the resolved options and exit.                            |
| `--quiet`                   | Suppress nonessential status lines.                             |
| `--cwd <dir>`               | Run tools in this directory instead of the launch directory.    |
| `--max-turns <n>`           | Stop after n agent turns. The value must be a positive integer. |
| `--yes`, `-y`, `-a`         | Allow commands without asking.                                  |
| `--watch`, `-w`             | Swap changed code into the running session.                     |
| `--no-watch`                | Turn off a watch set earlier on the command line.               |
| `--classic`, `-c`           | Use the append-only renderer.                                   |
| `--no-alt-screen`           | Keep the TUI in terminal scrollback.                            |
| `--theme <mode>`            | Start with a theme. Use `dark`, `light`, or `auto`.             |
| `--session <file>`, `-s`    | Persist session checkpoints to a file.                          |
| `--doctor`, `-d`            | Check auth and setup, then exit.                                |
| `--version`, `-v`, `-V`     | Print the version and exit.                                     |
| `--help`, `-h`              | Print usage and exit. The CLI rejects unknown long flags.       |

## Slash commands

The classic session supports four commands.
The commands are `/reset`, `/resume <file>`, `/help`, and `/exit`.
`/reset` clears the conversation.
`/resume <file>` continues a recording.
`/help` lists the commands.
`/exit` quits.

The interactive TUI supports more commands.
The commands are listed below.

- `/reset` clears the conversation.
- `/help` shows help. `/help <command>` shows help for one command.
- `/status [subcommand]` shows session details, usage, or context use.
- `/theme [subcommand]` lists or sets `dark`, `light`, and `auto`.
- `/models [model]` selects a model from the live catalog.
- `/variants [model] [variant]` selects a model and one thinking level.
- `/connect [subcommand]` opens provider setup when the host supports it.
- `/keys` shows the shortcut legend.
- `/compact` reports context use and states that compaction runs automatically.
- `/resume <file>` continues a recorded session.
- `/exit` quits.

The TUI also accepts `/usage` and `/context`.
`/usage` prints input and output token totals.
`/context` prints the context window percentage.
The aliases `/model`, `/thinking`, and `/provider` run `/models`, `/variants`, and `/connect`.
The aliases `/quit` and `/clear` run `/exit` and `/reset`.

Type `/` to open a command dropdown above the status bar.
The dropdown hides the repeated slash draft row.
Arrow keys move the selection.
Tab inserts the highlighted command.
Enter runs a leaf command or opens a submenu.
Escape closes the list.
`/theme auto` reads the terminal background color.
The light palette uses a white-ash background.
Successful selections update the status bar.
The selections reload the agent.
They do not add a chat line.
A line that starts with `/` and matches no command is unknown in both renderers.
The unknown command message lists every command and alias.
The typo never reaches the model.
The first Ctrl+C aborts the active task.

The agent summarizes earlier turns when the context fills.
The summary keeps facts from earlier turns in later turns.

## Approvals

Commands that can execute code ask before they run.
Read-only commands such as `ls`, `cat`, and `grep` run without asking.
Commands such as `bun`, `node`, `python`, and `git` ask first.
The CLI checks chained commands segment by segment.
The command `ls && rm -rf dist` still asks.

You can allow a command once.
You can allow it for the session.
You can deny it.
Both renderers share one session approval set.
The set matches a command pattern such as `bun test`.
Variants with different arguments do not ask again.
A denial goes back to the model.
The model can then try another approach.
Use `--yes` only for runs you trust.

Nothing is sandboxed.
Tools run with your own permissions.

## Clients

Clients stay thin on purpose. A client renders the ordered stream of kernel events and sends session commands back. It owns no agent logic, no dispatch, no policy checks, and no history or compaction decisions. Every client folds those events through the same pure reducer, passes the same conformance suite, and follows the same transport security and refusal rules, which is what makes it possible to add a new front end without adding a second agent. The designs live in [docs/canonical/architecture/05-clients](docs/canonical/architecture/05-clients/README.md).

- **Terminal CLI, shipped today.** `apps/cli` carries the append-only classic renderer and the Ink TUI. It owns the launcher link to the kernel process, type-ahead input, slash commands, approval presentation, headless one-shot output, and doctor diagnostics.
- **Headless server, shipped today.** This one is a host rather than a client. `apps/server` exposes the agent loop over HTTP and SSE, builds one agent per session from injected `deps`, and reuses the core `AgentEvent` stream unchanged, so any program that can speak HTTP and SSE can drive a session.
- **Thin protocol TUI, in flight.** The protocol, launcher, kernel process, and socket backend have landed, and this client is the remaining Part 2 slice. It will render kernel events only, with no dispatch, policy, or history of its own.
- **Web client, planned.** Target design in tranche S3, and no web surface exists yet. It reuses the existing headless server routes and SSE stream instead of inventing a new backend.
- **Desktop client, planned.** Target design in tranche S5, strictly after the web client is proven. It packages the web client, with no new agent surface and no new protocol.

To run the server host, use `bun run server` from the repository root and you get the HTTP and SSE server on `127.0.0.1:4123`. `MORSE_HOST` and `MORSE_PORT` move the bind, `MORSE_API_TOKEN` sets the bearer token (leave it unset and the server generates one at startup and prints it), and `MORSE_SESSION_DIR` turns on disk sessions, without it they stay in memory. The routes and runtime behavior live in [docs/canonical/server-runtime.md](docs/canonical/server-runtime.md), and the server design is in [docs/canonical/server.md](docs/canonical/server.md).

## Development

After cloning, run `bun run setup` once so the pre-commit gates are installed.

The table lists the commands you run most often.

| Command                        | Does                                                     |
| ------------------------------ | -------------------------------------------------------- |
| `bun run check`                | Type-check all packages and scripts.                     |
| `bun run static`               | Run every static gate CI runs (types, lint, hygiene, boundaries, cycles, dead code, secrets, docs, format, audit). |
| `bun run setup`                | Install dependencies and the pre-commit gates (once per clone). |
| `bun run new-module <path>`    | Scaffold a module: source, test, README, and manifest entry. |
| `bun run lint`                 | Run ESLint against the ratchet baseline.                 |
| `bun run test`                 | Run the tests.                                           |
| `bun run fmt`                  | Format all files.                                        |
| `bun run dev`                  | Run the CLI in watch mode.                               |
| `bun run build`                | Compile to `dist/morse.exe`.                             |
| `bun run boundaries`           | Check package import rules.                              |
| `bun run modules`              | Check the directories listed in `modules.json`.          |
| `bun run docs:check`           | Check generated files and documented script paths.       |
| `bun run docs:generate`        | Regenerate the generated status and module docs.         |
| `bun run dup`                  | Report duplicated code.                                  |
| `bun run verify-connect`       | Check connect providers, storage, models, and streaming. |
| `bun run server`               | Start the headless server.                               |
| `bun scripts/upgrade-score.ts` | Check the patch scorecard and regenerate its report.     |

The file `docs/generated/upgrade-scorecard.tsv` records patches for five areas.
The areas are interface, architecture, interaction, flows, and rendering.
Run `bun scripts/upgrade-score.ts --write` to verify each claimed patch against a real file.
The command also regenerates the scorecard index.
It regenerates the category files under `docs/generated/scorecard` as well.
The file `lefthook.yml` runs gates on every commit.
The gates cover types, tests, format, file size, hygiene, boundaries, modules, lint, cycles, dead code, secrets, licenses, duplication, test integrity, and generated docs.
CI runs `bun run static` plus the tests.

Run `bun run docs:generate` after you change a manifest.
The command writes the full script list to `docs/generated/generated-status.md`.
Read that file when you need a script that this table does not list.

## Layout

- `packages/core` (`@morse/core`) owns the agent loop, compaction, tools, and port types. `createAgent` takes a config with required `deps`. Core holds no adapter implementations.
- `packages/adapters/codex` (`@morse/adapters-codex`) owns Codex auth, the model catalog, and the streaming provider.
- `packages/adapters/local` (`@morse/adapters-local`) owns the filesystem and shell runner.
- `packages/connect` (`@morse/connect`) owns saved connections, credential references, and the remote model catalog. `RemoteDeps` carries only `model`, `credentials`, and `models` from one connect path.
- `packages/ui` (`@morse/ui`) owns theme tokens and formatting for both renderers.
- `apps/cli` (`@morse/cli`) builds a fresh set of deps for each agent in `agents.ts`. It owns the terminal sessions and renderers.
- `apps/server` (`@morse/server`) exposes the agent loop over HTTP and SSE. It restores sessions from disk.

The `exports` map in core exposes only listed subpaths.
The CLI cannot import core internals through an unlisted subpath.

Start at `AGENTS.md` when you work on this repository for the first time.
That file maps each folder and names the skill for each area.
Every package folder also has its own README.
Start at `docs/README.md` for the docs map.
Read `docs/canonical/design.md` for design decisions and measurements.
Read `docs/archive/architecture-audit.md`, `docs/archive/implementation-status.md`, `docs/archive/implementation-evidence.md`, and `docs/archive/remediation-plan.md` for the audit records.
Start the headless server from `apps/server` with `bun run server`.
Read `docs/canonical/server.md` for the server design.
Read `docs/canonical/server-runtime.md` for routes and runtime behavior.
