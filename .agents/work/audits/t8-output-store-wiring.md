# T8 output store wiring

Status: done.

## Change

- `Deps` in `packages/core/src/agent/types.ts` gains optional `outputStore` and `maxToolOutputChars`, documented the same way as the `ToolContext` fields.
- `dispatch` in `packages/core/src/agent/agent.ts` passes both into the `ToolContext`, so `runToolIn` caps successful output when they are set.
- `packages/core/src/agent/agent.test.ts` adds two focused tests: with a store, large output reaches the model capped with an expandable reference; without a store, the same output is unchanged.

## Command output

`bun test packages/core/src/agent/agent.test.ts`:

```
bun test v1.4.4 (38afee6c8)

 10 pass
 0 fail
 30 expect() calls
Ran 10 tests across 1 file. [553.00ms]
```

NUL scan of every changed file:

```
packages/core/src/agent/types.ts nul-bytes=0
packages/core/src/agent/agent.ts nul-bytes=0
packages/core/src/agent/agent.test.ts nul-bytes=0
```

## Blockers

None.
