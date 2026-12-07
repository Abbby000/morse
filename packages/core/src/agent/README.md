# agent

This folder owns the agent engine.
It owns the turn loop, run state, approvals policy, model selection, errors, instructions, checkpoints, and hot reload runtime.
One agent instance owns one history.
One agent runs one turn at a time.

Read the skill in `.agents/skills/morse-core-agent/SKILL.md` before you change loop behavior.

## Start here

| File                 | Owns                                                           |
| -------------------- | -------------------------------------------------------------- |
| `agent.ts`           | `createAgent`, the loop, compaction calls, limits, events      |
| `types.ts`           | `Deps`, `HistoryItem`, `AgentEvent`, `RunResult`, `StopReason` |
| `approval.ts`        | Command segmentation and the read-only allowlist               |
| `model-selection.ts` | Default model pick, resolve, context budget                    |
| `runtime.ts`         | `CoreRuntime`, tool reload, instruction reload                 |
| `request.ts`         | One provider request with retry and credential refresh         |
| `checkpoint.ts`      | Checkpoint shape helpers                                       |
| `errors.ts`          | `MorseError` and error kinds                                   |
| `instructions.ts`    | Base system instructions                                       |
| `priority.ts`        | Priority handling for run limits                               |
| `stable-json.ts`     | Stable JSON for signatures and cache keys                      |

## Rules that matter here

Tool failures are results, not exceptions.
Only auth, network, provider, and cancel failures throw `MorseError`.
A tool call and its result stay together as one `tool_round` history item.
The loop keeps the last assistant text for `turn_limit` and `context_limit`.
The default turn cap is 200.
Repeated identical calls stop the run.
Token, cost, and failure limits can also stop the run.

`createAgent` captures `deps` at creation time.
A running agent never swaps credentials mid-turn.
Hosts build a fresh agent to apply new deps.
Hot reload swaps tools between turns, never during a turn.

## Tests

```
bun test packages/core/src/agent
bun run check
```

Key test files are `agent.test.ts`, `invariants.test.ts`, `approval.test.ts`, and `runtime.test.ts`.
Read the test for your change before you edit the loop.
