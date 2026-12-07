# morse

morse is a coding agent for your terminal.
The default backend is OpenAI Codex with your ChatGPT login.
Connect providers can supply remote credentials instead.
Core defines six tools, `read`, `edit`, `write`, `search`, `list`, and `bash`.
The CLI adds three decision tools on top, `record_decision`, `recall_decisions`, and `record_action`.

## Install

Install Bun 1.4 or newer.
CI pins Bun to 1.4.4.
For the default Codex path, run `codex login` once if you have no login yet.
The path reads `~/.codex/auth.json`.
Install the CLI from this repository with these commands.

```
cd apps/cli
bun link
cd ../..
bun link @morse/cli
```

The bin name is `morse`, and the entry is `apps/cli/src/main.ts`.
The linked `morse` runs your current source, so edits take effect without a rebuild.

## Run morse

```
morse
morse "fix the failing test in src/parse.test.ts"
morse --classic "fix the failing test in src/parse.test.ts"
morse --model luna --think high "add a test for the parser"
morse --record session.jsonl "add a test for the parser"
morse --replay session.jsonl
morse --doctor
```

Run `morse --help` for the full flag list.
The parser accepts `--flag=value` forms and a bare `--` terminator.
Read `apps/cli/README.md` for the CLI reference.

With no task, `morse` opens an interactive Ink TUI session on a TTY.
With a task on a TTY, `morse` opens the TUI and runs the task once inside it.
A classic run exits after one run, and so does a non-TTY run, a run with `--output-format`, and a run with `--prompt-file`.
Pass `--classic` for the append-only renderer.

### Slash commands

The classic session supports four commands.

- `/reset` clears the conversation.
- `/resume <file>` continues a recording.
- `/help` lists the commands.
- `/exit` quits.

The TUI supports more commands.
Type `/` to open the command dropdown.
Run `/help` in the TUI to list each command and alias.
An unknown slash command never reaches the model.

When history exceeds the budget, the agent drops and summarizes the oldest whole user-turn groups.
It always keeps the newest group.

## Approvals

Only the `bash` tool asks before it runs.
The other core tools run without an approval prompt.

- A command skips the prompt only when every segment in the chain is a known read-only command with no writing flag, no unquoted redirect, and no substitution. Examples are `ls`, `cat`, and `grep`.
- Any other segment asks first. The set includes `bun`, `node`, `python`, and `git`. The chained command `ls && rm -rf dist` also asks.
- You can allow a command once or for the session, or deny it.
- A session allowance comes from the first segment only and covers single commands, never a chain. The command `bun test` covers `bun test src/`. The pattern `rm -rf dist` does not cover `rm -rf src`.
- A denial returns an error that tells the model not to retry the same command.
- A non-interactive classic run denies shell commands that need approval and warns once.
- `--yes` allows commands without asking. Use `--yes` only for runs you trust.

Nothing is sandboxed.
Tools run with the permissions of your account.

## Architecture

Hosts compose the agent.
Core owns the agent logic and defines the ports.
Hosts pass port implementations to `createAgent` through `deps`.
Adapters supply the local filesystem, the shell runner, and the model providers.
Core imports no app and no adapter.
`architecture.json` states the import rules for every package.
Run `bun run boundaries` to check the rules.
Only subpaths listed in a package `exports` map resolve.
The CLI cannot import an unlisted core subpath.

| Folder                                              | Owns                                                                                                                          |
| --------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `packages/core` (`@morse/core`)                     | The turn loop, tools, context and compaction, approvals, checkpoints, and port types. Hosts fill the ports through `deps`.    |
| `packages/connect` (`@morse/connect`)               | Remote providers, saved connections, credential references, the remote model catalog, and the decision tools and store.       |
| `packages/ui` (`@morse/ui`)                         | Theme tokens, glyphs, layout, markdown parsing, and tool presentation data. This package imports no other `@morse` package.   |
| `packages/adapters/codex` (`@morse/adapters-codex`) | Codex auth, the model catalog, request encoding, and streaming response folding.                                              |
| `packages/adapters/local` (`@morse/adapters-local`) | The filesystem, the shell runner, platform detection, and the file session store. This package holds no agent policy.         |
| `apps/cli` (`@morse/cli`)                           | Argument parsing, entry, `deps` composition, the approvals UI, the classic session, and the Ink TUI. The bin name is `morse`. |
| `apps/server` (`@morse/server`)                     | A headless HTTP and SSE host. One agent runs per session. The server reuses the core `AgentEvent` stream unchanged.           |

The design breakdown lives in `docs/canonical/architecture/README.md`.
That tree splits the system into an execution core, protocol surfaces, memory and ontology, adapters and assurance, and clients.
`docs/canonical/design.md` records the implementation contract and the reasons for it.
`docs/canonical/module-map.md` names the owner of each directory.
Each design file states a status, and some files describe proposed design, not shipped behavior.
`docs/archive/` holds point-in-time history.
Confirm a claim from that folder in the code before you rely on it.
Start at `docs/README.md` for the map of the doc kinds.

## Headless server

Run `bun run server` from the repository root.
The server binds to `127.0.0.1` on port `4123` by default.
`MORSE_HOST` and `MORSE_PORT` change the bind, and `MORSE_API_TOKEN` sets the bearer token.
With no token source set, the server generates a token at startup and prints it.
`MORSE_SESSION_DIR` turns on disk sessions, and without it sessions stay in memory.
Read `docs/canonical/server-runtime.md` for the routes and runtime behavior.
Read `docs/canonical/server.md` for the server design.

## Development

The table lists the commands you run most often.

| Command                 | Does                                                        |
| ----------------------- | ----------------------------------------------------------- |
| `bun run check`         | Type-check all packages and scripts.                        |
| `bun run test`          | Run the tests.                                              |
| `bun run lint`          | Run ESLint over `apps`, `packages`, `scripts`, and `evals`. |
| `bun run fmt`           | Format files with Bun fmt.                                  |
| `bun run boundaries`    | Check package imports against `architecture.json`.          |
| `bun run modules`       | Check the directory layout promised by `modules.json`.      |
| `bun run docs:generate` | Regenerate the generated docs and boundary rules.           |
| `bun run docs:check`    | Check the generated files and the documented script paths.  |
| `bun run dev`           | Run the CLI in watch mode.                                  |
| `bun run build`         | Compile the CLI to `dist/morse.exe`.                        |
| `bun run dup`           | Report duplicated code.                                     |

The full script list lives in `docs/generated/generated-status.md`.
Run `bun run docs:generate` after you change `architecture.json`, `modules.json`, or the root package scripts.
Never edit a generated file by hand.
Edit the source and run the generator.

Lefthook runs the pre-commit set on every commit, covering types, stack verification, tests, test integrity, boundaries, modules, duplication, and docs checks.
Formatting, size, and hygiene checks cover staged files only.
CI runs stack verification, type checks, tests, boundaries, duplication, and docs checks on pushes and pull requests.

Start at `AGENTS.md` before your first change in this repository.
That file maps each folder to its skill and states the hard rules.
Read the nearest folder README next.
