# morse

morse is an ontology-driven agent framework for software work in the terminal. At its center sits one deep core module. A host composes every capability the agent needs, a model provider, a filesystem, a shell runner, an approval callback, and passes them in as `deps` when it calls `createAgent`. Core then owns the conversation and holds no adapter implementations of its own.

What makes the framework ontology-driven is that the agent does not reason from the raw transcript alone. It maintains a world model of the work in progress: entities such as files, commands, and checkpoints, the relations between them, and the provenance and freshness of every fact it holds, so a stale read receipt fails honestly instead of being trusted from memory. Domain vocabulary lives in ontology packs, declared as data with entity types, relation kinds, and constraints, and packs carry no behavior of their own.

Those declarations become decisions at one point only. A constraint engine turns pack rules into verdicts for the single policy gate that runs before any tool is dispatched, trust labels keep tool output and other retrieved data from ever acting as instructions, and claims about finished work resolve only from evidence recorded in an append-only ledger. When a session grows too long, compaction shrinks the history while preserving the goal, the acceptance criteria, the plan, the entities, and the claims that are still open. In the default setup the model backend is OpenAI Codex through your existing ChatGPT login, with no extra account to set up, and connect providers can supply remote credentials instead if you'd rather use those.

Core defines six tools the agent reaches for: `read`, `edit`, `write`, `search`, `list`, and `bash`. The CLI wires in three more on top, `record_decision`, `recall_decisions`, and `record_action`.

## Installation

You'll need Bun 1.4 or newer (CI runs 1.4.4). For the default Codex path, run `codex login` once if you haven't already, it reads `~/.codex/auth.json`. Then link the CLI from this repo:

```sh
cd apps/cli
bun link
cd ../..
bun link @morse/cli
```

That puts `morse` on your PATH, pointing straight at `apps/cli/src/main.ts`. Because of that, your edits take effect on the next run, with no rebuild in between.

> [!TIP]
> Something feels off after installing? Run `morse --doctor`. It checks your auth and setup, then exits.

## Usage

```sh
morse
morse "fix the failing test in src/parse.test.ts"
morse --classic "fix the failing test in src/parse.test.ts"
morse --record session.jsonl "add a test for the parser"
morse --replay session.jsonl
```

Run plain `morse` and you get an interactive session in the Ink-based TUI. Give it a task on a TTY and it opens the TUI and runs the task once inside it. Prefer plain output? Pass `--classic` for the append-only renderer. A classic run, a non-TTY run, and runs with `--output-format` or `--prompt-file` all do their one task and exit.

`morse --help` is the full flag list, models, recording, replay, themes, and the rest. The parser takes `--flag=value` forms and a bare `--` terminator.

The classic session keeps things small: `/reset`, `/resume <file>`, `/help`, and `/exit`. The TUI has more, and typing `/` opens a dropdown to pick from. Either way, a slash command that doesn't match anything stays in the UI and never reaches the model.

Long sessions look after themselves. When the history outgrows its budget, morse drops the oldest turns, summarizes them for the model, and always keeps the newest group.

## Approvals

Only shell commands, through the `bash` tool, stop to ask before they run. Read-only commands such as `ls`, `cat`, and `grep` just go ahead, but only when every segment of a chained command is read-only and carries no writing flag, unquoted redirect, or substitution. Anything else asks first, interpreters like `bun` and `node`, tools like `git`, and chains like `ls && rm -rf dist`.

When it asks, you can allow the command once, allow it for the session, or deny it. A session allowance is built from the first segment and only ever covers single commands, so `bun test` also covers `bun test src/`, but `rm -rf dist` doesn't cover `rm -rf src`. Denying sends an error back to the model telling it not to retry that same command. A non-interactive classic run denies commands that need approval and warns you once. And `--yes` skips the asking entirely, so keep that for runs you trust.

Nothing here is sandboxed. The tools run with your own permissions.

## How it works

morse is split into small packages that the hosts compose at startup. The CLI and the server are hosts: they build the agent by passing core a set of dependencies (`deps`) with a model provider, a filesystem, a shell runner, and an approval callback. Core owns the loop and defines the ports, and it imports no app and no adapter. `architecture.json` states the import rules for every package, you can check them with `bun run boundaries`, and only the subpaths a package lists in its `exports` map can be imported.

- **packages/core** (`@morse/core`) - the turn loop, tools, context and compaction, approvals, checkpoints, and the port types hosts fill in through `deps`
- **packages/connect** (`@morse/connect`) - remote providers, saved connections, credential references, the remote model catalog, and the decision tools and their store
- **packages/ui** (`@morse/ui`) - theme tokens, glyphs, layout, markdown parsing, and tool presentation data, imports no other morse package
- **packages/adapters/codex** (`@morse/adapters-codex`) - Codex auth, the model catalog, request encoding, and folding the streaming responses
- **packages/adapters/local** (`@morse/adapters-local`) - the filesystem, the shell runner, platform detection, and the file session store, no agent policy in here
- **apps/cli** (`@morse/cli`) - argument parsing, entry, `deps` composition, the approvals UI, the classic session, and the Ink TUI, this is the `morse` bin
- **apps/server** (`@morse/server`) - a headless HTTP and SSE host, one agent per session, reusing the core `AgentEvent` stream unchanged

Want the long version? The design breakdown lives in [docs/canonical/architecture](docs/canonical/architecture/README.md), split into an execution core, protocol surfaces, memory and ontology, adapters and assurance, and clients. [docs/canonical/design.md](docs/canonical/design.md) records the implementation contract and why it looks the way it does, and [docs/canonical/module-map.md](docs/canonical/module-map.md) says who owns each directory. One heads-up: some of those files describe proposed work rather than shipped behavior, and `docs/archive/` is point-in-time history. Check the status line, or the code, before you trust either. `docs/README.md` maps the whole docs tree.

## Clients

Clients stay thin on purpose. A client renders the ordered stream of kernel events and sends session commands back. It owns no agent logic, no dispatch, no policy checks, and no history or compaction decisions. Every client folds those events through the same pure reducer, passes the same conformance suite, and follows the same transport security and refusal rules, which is what makes it possible to add a new front end without adding a second agent. The designs live in [docs/canonical/architecture/05-clients](docs/canonical/architecture/05-clients/README.md).

- **Terminal CLI, shipped today.** `apps/cli` carries the append-only classic renderer and the Ink TUI. It owns the launcher link to the kernel process, type-ahead input, slash commands, approval presentation, headless one-shot output, and doctor diagnostics.
- **Headless server, shipped today.** This one is a host rather than a client. `apps/server` exposes the agent loop over HTTP and SSE, builds one agent per session from injected `deps`, and reuses the core `AgentEvent` stream unchanged, so any program that can speak HTTP and SSE can drive a session.
- **Thin protocol TUI, in flight.** The protocol, launcher, kernel process, and socket backend have landed, and this client is the remaining Part 2 slice. It will render kernel events only, with no dispatch, policy, or history of its own.
- **Web client, planned.** Target design in tranche S3, and no web surface exists yet. It reuses the existing headless server routes and SSE stream instead of inventing a new backend.
- **Desktop client, planned.** Target design in tranche S5, strictly after the web client is proven. It packages the web client, with no new agent surface and no new protocol.

To run the server host, use `bun run server` from the repository root and you get the HTTP and SSE server on `127.0.0.1:4123`. `MORSE_HOST` and `MORSE_PORT` move the bind, `MORSE_API_TOKEN` sets the bearer token (leave it unset and the server generates one at startup and prints it), and `MORSE_SESSION_DIR` turns on disk sessions, without it they stay in memory. The routes and runtime behavior live in [docs/canonical/server-runtime.md](docs/canonical/server-runtime.md), and the server design is in [docs/canonical/server.md](docs/canonical/server.md).

## Development

The commands you'll reach for most days:

- `bun run check` - type-check all packages and scripts
- `bun run test` - run the tests
- `bun run lint` - run ESLint over `apps`, `packages`, `scripts`, and `evals`
- `bun run fmt` - format the tree
- `bun run boundaries` - check package imports against `architecture.json`
- `bun run modules` - check the layout promised by `modules.json`
- `bun run docs:generate` / `bun run docs:check` - regenerate the generated docs and boundary rules, or just check them
- `bun run dev` - run the CLI in watch mode
- `bun run build` - compile the CLI to `dist/morse.exe`
- `bun run dup` - report duplicated code

Generated files are never hand-edited. Change `architecture.json`, `modules.json`, or the root package scripts, then run `bun run docs:generate` and let it rewrite `docs/generated/generated-status.md` and friends. That generated status file also holds the full script list, so you don't need to memorize the table above.

Lefthook runs its checks on every commit, with formatting, size, and hygiene checks scoped to staged files. CI runs stack verification, type checks, the tests, boundaries, duplication, and the docs check on pushes and pull requests.

New to the repo? Start at [AGENTS.md](AGENTS.md). It maps each folder to its skill and states the hard rules, then read the nearest folder README before you touch anything.
