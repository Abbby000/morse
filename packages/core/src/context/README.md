# context

This folder owns context assembly and compaction planning.
It merges typed fragments into one turn under a token budget.
It plans which history groups to drop when the budget fills.
It does not call the model.
The agent loop calls the model to summarize dropped groups.

## Start here

| File            | Owns                                         |
| --------------- | -------------------------------------------- |
| `types.ts`      | `ContextFragment`, `AssembledContext`        |
| `assemble.ts`   | `assembleContext`, `estimateTokens`          |
| `compaction.ts` | Grouping, compaction plan, transcript digest |
| `index.ts`      | Public exports                               |

## Rules that matter here

A compaction group is one user message.
The group includes everything the model did in answer.
A `tool_round` item is never split across groups.
The newest group is always kept.
Over-budget history drops the oldest whole groups first.
Callers may pass a `retain` predicate.
Groups holding a retained goal, plan, entity or claim item are kept whole,
even over budget.

Server-reported input tokens are the true size.
Core estimates at 4 characters per token before the first server report.
The budget comes from `auto_compact_token_limit` when present.
Otherwise the budget is `context_window` minus headroom.

Keep these functions pure.
They take typed values and return typed values.
No filesystem, network, or clock access belongs here.

## Tests

```
bun test packages/core/src/context
bun run check
```
