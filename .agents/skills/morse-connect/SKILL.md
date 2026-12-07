---
name: morse-connect
description: Use when you change remote providers, saved connections, credential references, the model catalog bridge, decision tools, or the connect store in packages/connect. Covers RemoteDeps, protocol adapters, stable providers, and store migrations.
---

# morse connect

Read `packages/connect/README.md` first.
Read the README in the subfolder you will edit.
Public exports live in `src/index.ts`.
Host wiring matters most here.
Most connect bugs are wiring bugs between manager, store, and deps.

## The one output shape

Hosts need three things from connect.
They are `model`, `credentials`, and `models`.
That trio is `RemoteDeps`.
Nothing else crosses into core from connect.
If a change needs a fourth slot, stop and question the design.
Core `Deps` already has fixed slots.

Two entry points build `RemoteDeps`.

- `connectDeps` in `src/host-deps.ts` builds deps from a manager.
- `stableConnectDeps` in `src/stable-deps.ts` wraps deps so provider identity stays stable across calls.

Hosts prefer stable deps when they hold deps long term.
The CLI and server both try stable deps first.
They fall back to plain connect deps.
They fall back to Codex when no manager exists.
Keep that fallback order in new hosts.
Read `createAgentDeps` in `apps/cli/src/agents.ts` and `resolveServerConfig` in `apps/server/src/config.ts`.

## Manager and registry

`createConnectManager` in `src/manager.ts` owns connection state.
It reads and writes through the store.
It exposes views for hosts.
Views carry ids and labels.
Views must not carry secret key material.

Provider definitions live in `src/registry.ts` and `src/protocols/types.ts`.
A provider definition names id, label, protocol, and endpoints.
Register a provider once.
Do not scatter provider ids as string literals in hosts.

Domain types live in `src/domain.ts`.
Port and view types live in `src/types.ts`.
Add types in the file that owns the idea.
Hosts import from the package index.

## Protocol adapters

Wire formats live in `src/protocols`.
One file per format.

- `anthropic.ts` for Anthropic Messages.
- `gemini.ts` for Gemini.
- `openai.ts` for OpenAI.
- `opencode-server.ts` for the OpenCode server shape.
- `opencode-hybrid.ts` for the hybrid shape.
- `transport.ts` for shared HTTP and streaming.

`src/model-adapter` wraps those files in one `ModelProvider`.
`createStableProvider` there owns routing.
Route picks provider and protocol.
Protocol encodes the wire body.
Adapter owns fallback only when options ask for it.
Do not add silent fallback.
Wrong provider selection must fail loud in tests.

Parse tool arguments once per format.
Bad JSON becomes `argsError` on the call.
The agent turns that into a failed tool result.
Do not throw raw JSON errors at the model.

## Credentials and secrets

Token material stays out of views and exports.
Exports carry credential references.
A reference names kind and id.
It never carries the secret value.

Encryption helpers live in `src/crypto.ts`.
Routes for key use go through those helpers.
Do not add a second encryption path.
Do not log key material, headers with keys, or store rows.
Doctor and status views show health only.

Credential sources implement core `CredentialSource`.
`access()` returns bearer and account.
`invalidate()` drops cached credentials.
401 handling in core calls invalidate, then retries once.
Keep invalidate cheap and safe to call twice.

## Store

Persistence lives in `src/store`.
`index.ts` is the only public door.
`schema.ts` owns tables.
`database.ts` owns open, migrate, and query code.
`mappers.ts` turns rows into domain values.
Migrations also pass through `src/migrations.ts`.

Schema change checklist.

1. Change `schema.ts`.
2. Add a migration in `src/migrations.ts`.
3. Map new rows in `mappers.ts`.
4. Test with a temp database path.
5. Run connect tests with no network.

Never point tests at a real user store.
Temp path per test.
Clean up the temp folder in the test.

## Decision tools

Decision tracking lives in `src/decision-tools.ts` and `src/decision-context.ts`.
Tools record decisions, edges, and recall data.
Context has a size limit.
`DECISION_CONTEXT_LIMIT` caps what enters the prompt.
Respect the cap.
Unbounded decision history in the prompt breaks context budgets in core.

Decision writes go through the store port.
Keep decision logic out of protocol files.
Protocols speak to providers.
Decisions record host work.

## Catalog bridge

Hosts select models from `models.list()`.
Connect builds that catalog from provider definitions and saved connections.
Catalog entries must fill core `ModelInfo` fields.
Fields are slug, display name, context window, auto compact limit, base instructions, reasoning levels, priority, and API support.

Missing context window breaks compaction budgets.
Missing reasoning levels break `--think` validation.
Test catalog shape when you add a provider.
Live catalog checks need keys.
Unit tests must pass with none.

## Tests to run

```
bun test packages/connect
bun run verify-connect
bun run verify-opencode
bun run boundaries
bun run check
```

Live verify scripts need provider keys or local services.
Say so in your report when you skip them.
Never claim a live check passed from a unit test run.
