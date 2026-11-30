# Module map

This document names the owner of each directory. `scripts/check-boundaries.ts` enforces the import rules from `architecture.json`. Run `bun run docs:generate` after changing `architecture.json`.

## Apps are hosts

`apps/cli` owns terminal presentation. It holds the Ink TUI, the classic renderer, argument parsing, and the CLI entry point. It composes libraries into one terminal agent.

`apps/server` owns HTTP and SSE transport. It holds routing, authentication, session lookup, and the server entry point. It composes libraries into one headless agent.

A future `apps/desktop`, `apps/web`, or `apps/app` owns its own window, browser, or application shell. Each host gets its own composition file and capability grants. No host imports another host. No host puts domain rules in its own directory.

## Packages are libraries

`packages/core` owns the agent domain. It holds the run loop, events, tools, ports, prompts, context, skills, and capability rules. Core imports builtins and zod. Core never imports an app or an adapter.

`packages/ui` owns terminal rendering primitives. It holds themes, glyphs, markdown parsing, and shared text layout. UI imports nothing local. Hosts import UI.

`packages/connect` owns remote connections. It holds provider definitions, credential refs, the model catalog bridge, and the protocol adapters that talk to remote APIs. Connect imports core. Hosts import connect.

`packages/adapters/codex` owns the Codex wire format. It holds auth, model discovery, request encoding, and SSE folding for Codex. It imports core only.

`packages/adapters/local` owns OS mechanism. It holds filesystem access, process spawning, platform detection, and local sandbox execution. It imports core only.

## New additions

Additions live beside the domain they serve. Each has one owner and a small public surface. `modules.json` lists the owned directories and files. `bun run docs:generate` writes the current table to `docs/generated-modules.md`. `bun run modules` checks that the listed files exist.

## Naming rules

A file name states the single thing the file owns. `registry.ts` registers and looks up. `parse.ts` turns external text into a typed value. `assemble.ts` combines typed values into one output. `compose.ts` builds dependencies for one host. Avoid names such as `utils.ts`, `helpers.ts`, `shared.ts`, and `common.ts`.

## Verification

`bun run boundaries` checks imports in source and test files against `architecture.json`. A test may import its own package by name. `bun run modules` checks the layout in `modules.json`. `bun run docs:check` verifies generated status files. `bun run check` checks types. `bun test` runs behavior tests. A new package needs a package manifest, an `architecture.json` rule, and a generated-doc refresh in the same change.
