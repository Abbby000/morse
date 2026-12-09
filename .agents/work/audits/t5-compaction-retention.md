# T5: compaction retention

## Change

`planCompaction` in `packages/core/src/context/compaction.ts` gained an optional
fourth parameter:

```ts
retain?: (item: HistoryItem) => boolean
```

Any group containing an item where `retain` returns true is kept whole, even
when that pushes the plan over the budget. The newest-group rule is unchanged,
and `keep`/`drop` stay in original history order. Omitting `retain` preserves
the previous newest-groups behavior.

## Tests

Added to `packages/core/src/context/compaction.test.ts`:

- a retained item in the oldest group survives a budget that would otherwise
  drop it, and its tool round stays intact
- omitting `retain` keeps the current newest-groups behavior
- the same history and retain predicate produce an equal plan twice

## Test output

```
bun test v1.4.4 (38afee6c0)
```

```
bun test packages/core/src/context/compaction.test.ts

bun test v1.4.4 (38afee6c0)

 11 pass
 0 fail
 25 expect() calls
Ran 11 tests across 1 file. [215.00ms]
```

## Files

- `packages/core/src/context/compaction.ts`
- `packages/core/src/context/compaction.test.ts`

Both files scanned for NUL bytes: none.
