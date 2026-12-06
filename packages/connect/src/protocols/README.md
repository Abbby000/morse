# protocols

This folder owns remote provider wire formats.
Each file speaks one provider or one transport shape.
The model adapter wraps these files in one `ModelProvider`.
Core sees none of this wire detail.

## Start here

| File                 | Owns                                           |
| -------------------- | ---------------------------------------------- |
| `anthropic.ts`       | Anthropic Messages wire format                 |
| `gemini.ts`          | Gemini wire format                             |
| `openai.ts`          | OpenAI wire format                             |
| `opencode-server.ts` | OpenCode server wire format                    |
| `opencode-hybrid.ts` | OpenCode hybrid wire format                    |
| `transport.ts`       | Shared HTTP transport and stream handling      |
| `types.ts`           | `ProviderDefinition` and shared protocol types |
| `index.ts`           | Public exports                                 |

## Rules that matter here

One file per wire format.
Provider quirks stay in that provider file.
Shared stream and HTTP logic belongs in `transport.ts` only.
Do not copy transport code into a provider file.

Parse tool arguments once at this boundary.
Bad JSON becomes `argsError` on the call.
The agent feeds that result back to the model.

Register a new provider in `../registry.ts` after its file works.
Add its protocol id to the domain types in `../domain.ts`.

## Tests

```
bun test packages/connect/src/protocols
bun run verify-connect
bun run check
```

Live provider checks need keys.
Unit tests must pass with no keys and no network.
