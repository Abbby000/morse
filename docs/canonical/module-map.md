# Module map

This document names the owner of each directory.
The file `scripts/check-boundaries.ts` enforces the import rules from `architecture.json`.
Run `bun run docs:generate` after you change `architecture.json`.

## Apps are hosts

`apps/cli` owns terminal presentation.
It holds the Ink TUI, the classic renderer, argument parsing, and the CLI entry point.
It composes libraries into one terminal agent.

`apps/server` owns HTTP and SSE transport.
It holds routing, authentication, session lookup, and the server entry point.
It composes libraries into one headless agent.

A future `apps/desktop`, `apps/web`, or `apps/app` owns its own window, browser, or application shell.
Each host gets its own composition file and capability grants.
No host imports another host.
No host puts domain rules in its own directory.

## Packages are libraries

`packages/core` owns the agent domain.
It holds the run loop, events, tools, ports, prompts, context, skills, and capability rules.
Core depends on zod.
Core never imports an app or an adapter.

`packages/ui` owns terminal rendering primitives.
It holds themes, glyphs, markdown parsing, and shared text layout.
UI imports nothing from another package.
Hosts import UI.

`packages/connect` owns remote connections.
It holds provider definitions, credential references, the model catalog bridge, and protocol adapters for remote APIs.
Connect imports core.
Hosts import connect.

`packages/adapters/codex` owns the Codex wire format.
It holds auth, model discovery, request encoding, and SSE folding for Codex.
It imports core only.

`packages/adapters/local` owns OS mechanism.
It holds filesystem access, process spawning, platform detection, and local sandbox execution.
It imports core only.

## Add a module

Additions live beside the domain they serve.
Each addition has one owner and a small public API.
The file `modules.json` lists the owned directories and files.
Run `bun run docs:generate` to write the current table to `docs/generated/generated-modules.md`.
Run `bun run modules` to check that the listed files exist.

## Naming rules

A file name states the single thing the file owns.
The file `registry.ts` registers and looks up.
The file `parse.ts` turns external text into a typed value.
The file `assemble.ts` combines typed values into one output.
The file `compose.ts` builds dependencies for one host.
Avoid names such as `utils.ts`, `helpers.ts`, `shared.ts`, and `common.ts`.

## Verification

Run `bun run boundaries` to check imports against `architecture.json`.
The check covers source files and test files.
A test may import its own package by name.
Run `bun run modules` to check the layout in `modules.json`.
Run `bun run docs:check` to verify generated status files.
Run `bun run check` to check types.
Run `bun test` to run behavior tests.
Add a package manifest, an `architecture.json` rule, and a generated doc refresh in the same change when you add a new package.
