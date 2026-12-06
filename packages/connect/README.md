# @morse/connect

Connect owns remote model providers.
It owns saved connections, credential references, the remote model catalog, and decision tools.
Hosts turn connect output into core `RemoteDeps`.
`RemoteDeps` carries only `model`, `credentials`, and `models`.

Read the skill in `.agents/skills/morse-connect/SKILL.md` before you change provider wiring or the store.

## Start here

| Task               | Read first                                              |
| ------------------ | ------------------------------------------------------- |
| Host wiring        | `src/host-deps.ts`, then `src/stable-deps.ts`           |
| Connection state   | `src/manager.ts`, then `src/types.ts`                   |
| Provider list      | `src/registry.ts`, then `src/protocols/index.ts`        |
| One model provider | `src/model-adapter/adapter.ts`                          |
| Wire formats       | `src/protocols/` (one file per provider)                |
| Saved data         | `src/store/index.ts`, then `src/store/schema.ts`        |
| Keys and secrets   | `src/crypto.ts`                                         |
| Decision tools     | `src/decision-tools.ts`, then `src/decision-context.ts` |

The public entry is `src/index.ts`.
It exports `createConnectManager`, `connectDeps`, and `stableConnectDeps`.
It also exports the types in `src/domain.ts` and `src/types.ts`.

## Subfolders

- [model-adapter](src/model-adapter/README.md) wraps protocol adapters in one `ModelProvider`.
- [protocols](src/protocols/README.md) owns Anthropic, Gemini, OpenAI, and OpenCode wire formats.
- [store](src/store/README.md) owns connection persistence behind the store index.

## How to change code here

Add a provider in the protocols folder first.
Then register it in `src/registry.ts`.
Then wrap it through the model adapter.
Do not let a protocol file leak its wire types into core.

Keep credential references free of token material.
Exports carry references.
Exports never carry secret values.

Keep schema, database, and mappers behind `src/store/index.ts`.
Other folders import the store index only.

## Tests

```
bun test packages/connect
bun run verify-connect
bun run boundaries
bun run check
```

`bun run verify-connect` needs live provider access for some checks.
Say so in your report when you skip it.
