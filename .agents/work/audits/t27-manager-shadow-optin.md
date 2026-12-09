# T27: connect manager shadow opt-in

## Status

Done. The connect manager now exposes shadow routing to hosts. Focused test is green.

## Files changed

- `packages/connect/src/types.ts`: added `ShadowRoutingOptions` (`candidate: RouteSelector`, `enabled?: boolean`) and `readonly shadow?: ShadowRoutingOptions` on `ConnectManagerOptions`.
- `packages/connect/src/connections/manager.ts`: stores `options.shadow` and passes it to `createStableProvider` from `stableProvider()` only when defined.
- `packages/connect/src/connections/manager.test.ts`: added one test, `shadow routing records the candidate pick while the real route runs`.

Nothing in `packages/connect/src/model-adapter` was edited; those files are dirty from their single writer and were read only.

## Deviation from the task text

The task asked for `ShadowRoutingOptions` to be exported from `packages/connect/src/model-adapter/types.ts` and used by `StableProviderOptions.shadow`. That directory is dirty from its single writer and the task also said to leave it alone except for reading, so I did not touch it. `ShadowRoutingOptions` is defined in `packages/connect/src/types.ts` instead. It is structurally identical to the inline `StableProviderOptions.shadow` shape, so the manager passes it through without any adapter change. When the model-adapter writer lands its own named type, the two definitions can be unified.

## Test

`bun test packages/connect/src/connections/manager.test.ts` -> 7 pass, 0 fail, 51 expect() calls, 3.93s.

The new test builds a manager with a temp data dir, an OpenAI fake, an `openrouter` key, the active model `openrouter/gpt-test`, and `shadow: { enabled: true, candidate }`. The candidate returns a `claude/claude-test` route. It asserts:

- `stableProvider().shadowPicks` is defined.
- One real `streamTurn` run returns the fake server's `hello world` output.
- The recorded pick has `candidate: { provider: "claude", model: "claude-test" }` and `executed: { provider: "openrouter", model: "gpt-test" }`.
- The fake server received the `/chat/completions` call with the incumbent `Bearer openrouter-a` secret, so the executed route did not change.

`bunx tsc --noEmit` reports no errors for any `packages/connect` file (the repo-wide run exits nonzero for unrelated files outside this scope).

## NUL scan

Clean (no NUL bytes) in all three changed files.

## Blockers

None. The only open point is the type-location deviation above, caused by the conflicting instructions.
