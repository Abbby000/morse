# @morse/adapters-codex

This adapter owns the Codex wire format.
It owns Codex auth, the model catalog fetch, request encoding, and SSE folding.
It imports core types only.
It knows nothing about terminals, HTTP servers, or connect providers.

Read the skill in `.agents/skills/morse-adapters/SKILL.md` before you change auth or request encoding.

## Start here

| Task                   | Read first                           |
| ---------------------- | ------------------------------------ |
| Token read and refresh | `src/auth.ts`                        |
| Auth file and base URL | `src/config.ts`                      |
| Model catalog          | `src/models.ts`                      |
| Request and SSE fold   | `src/provider.ts`, then `src/sse.ts` |

The public entry is `src/index.ts`.
It exports `createTokenSource`, `fetchModels`, `listModels`, `encodeHistory`, `requestTurn`, and `parseSse`.
It also exports the `codexAdapter` object with every remote slot filled.

## How to change code here

Keep all Codex wire types in this package.
Core types stay provider neutral.
Tool arguments are parsed once in `src/provider.ts`.
Bad tool arguments become `argsError` on the call.
The agent feeds that error back to the model.

Auth writes back only when the refresh rotates the refresh token.
The write uses a temp file, a rename, and a compare-and-swap check on the old token.
Never log token values.
The doctor reads token health without printing secrets.

Model slugs and reasoning levels come from the live catalog.
Do not hardcode a slug list or an effort list.

## Tests

```
bun test packages/adapters/codex
bun run scripts/verify-auth.ts
bun run scripts/verify-turn.ts
bun run check
bun run boundaries
```

The verify scripts call the live Codex backend.
They need a valid Codex login.
Say so in your report when you skip them.
