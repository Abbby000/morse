---
name: morse-core-agent
description: Use when you change the agent loop, turn limits, tool dispatch, compaction, approvals, checkpoints, model selection, hot reload, or run events in packages/core. Covers createAgent, Deps, HistoryItem, stop reasons, and the traps that break hosts silently.
---

# morse core agent

Read `packages/core/README.md` and `packages/core/src/agent/README.md` first.
Data shapes live in `packages/core/src/agent/types.ts`.
Read that file before you change behavior.

## The loop in one page

`createAgent(config)` captures `deps` once.
It returns `run`, `reset`, `resume`, `snapshot`, `checkpoint`, `restore`, and `listCheckpoints`.
`run(prompt, options)` rejects an empty prompt.
It rejects a second concurrent run.
The kernel phase decides busy state.
`running` and `awaiting_tool` both mean busy.
There is no second busy flag to copy.

On the first run, `ensureReady` loads the catalog.
It resolves the model with `resolveModel`.
It builds instructions from the host builder.
It appends extra instructions and selected skill text.
Later runs reuse that ready state.
Model choice does not refresh per turn.
A host that needs a new model builds a new agent.

Each turn checks the context budget before the model call.
Over budget, `planCompaction` drops oldest whole groups.
The loop calls `summarize` for a handover note.
That call uses effort `low`, no tools, and a fixed instruction.
Failure in that call falls back to plain truncation.
Cancel during that call still throws.

## Stop reasons and limits

`StopReason` has six values.

- `end_turn` the model answered with no tool calls.
- `turn_limit` the turn cap stopped the run.
- `context_limit` compaction could not fit history in budget.
- `token_limit` configured token cap stopped the run.
- `cost_limit` configured cost cap stopped the run.
- `failure_limit` repeated tool failures stopped the run.

Defaults and guards matter.

- Default max turns is 200.
- Identical call signatures stop after the repeat guard trips.
- `maxCostUsd` without token prices throws at creation time.
  That error is a `MorseError` of kind `provider`.
- Non-positive `maxTokens`, `maxCostUsd`, or `maxRepeatedFailures` throws at creation time.

Stopped runs return the last assistant text.
Never return empty text for `turn_limit` or `context_limit`.
Hosts render that text and the stop reason.

## History rules

`HistoryItem` has four shapes.
User, assistant, summary, and tool round.
A tool round holds the call and the result together.
That pairing makes a half-committed exchange unrepresentable.
Do not split a call from its result into two items.

Assistant items carry `continuation` when the provider emits opaque reasoning.
The Codex adapter replays that payload on later turns.
Checkpoint save clones history with `structuredClone`.
Restore clones again.
Mutating a returned snapshot must not mutate live history.

`snapshot()` feeds hot reload and host replacement.
`resume(items)` replaces history.
`reset()` clears history, tracker, and cache key state on the next run path.
Read the exact methods in `agent.ts` before you change them.

## Tool dispatch rules

Dispatch builds one `ToolContext` per call.
The context carries cwd, shell, signal, approval, fs, runner, capabilities, sandbox, and world model.
Approval goes through `deps.approval.approve`.
Tools never prompt the human themselves.

A call with `argsError` never reaches a tool.
Dispatch returns a failed tool result for it.
Schema validation errors also return as tool results.
The model can correct bad arguments.
Only auth, network, provider, and cancel throw `MorseError`.

Capabilities and world model gates run at dispatch.
A missing capability returns an unavailable result.
A stale read receipt returns an error result.
Neither throws to the model as a crash.

## Approval policy

Core owns policy.
The host owns the human.
`splitSegments` in `packages/core/src/agent/approval.ts` splits on shell operators.
Quotes are respected.
Redirections, substitutions, and mutating flags deny by default.
Wrappers such as `env` classify the wrapped command.
Read-only commands run with no prompt.
Interpreters and version control always ask.
No approver configured means deny for anything not read-only.

Session approval memory lives in hosts.
Hosts match a command pattern such as `bun test`.
Variants with new arguments reuse the pattern.
Do not add a second memory in core tools.

## Model selection and budget

`packages/core/src/agent/model-selection.ts` owns pick and budget logic.
`pickDefault` skips review specializations.
Raw priority order can pick a review model.
That trap is why the filter exists.
`contextBudget` returns `autoCompactTokenLimit` when set.
Otherwise it returns `contextWindow` minus headroom.
Reasoning effort validates against the model advertised levels.
Never hardcode a slug list or an effort list in core.

Token prices are optional host config.
`costUsd` appears on results and `run_complete` only when prices are set.
Hosts that set a cost cap must also set token prices.

## Events

Events go through a run journal.
Order is user message, run start, usage per turn, tool events, compaction, run complete.
The journal drops a partial streamed answer before a retry with `assistant_reset`.
Hosts must handle every event type.
The CLI switch is exhaustive with a `never` check.
A new event type breaks that switch on purpose.
Update all host switches in the same change.

`run_complete` carries stop reason, usage, duration, model, and context percent.
It also carries cost when prices are set.
Replayed sessions show original duration.
Duration comes from the event, not the replay clock.

## Checkpoints

`Deps.sessionStore` is optional.
Without a store, checkpoint calls return null or false.
With a store, the loop saves after completed runs.
It saves on reset and resume paths.
Saves chain through `pendingSave`.
Read that chain before you add a save site.
A save error reports through the checkpoint error callback.
It does not crash the run.

Checkpoint version is 1.
History, cwd, model, and effort ride along.
Opaque continuation must round-trip.
Test that round-trip when you touch serialization.

## Hot reload

`CoreRuntime` in `packages/core/src/agent/runtime.ts` owns tools and instruction builder.
`createCoreRuntime` starts at version 0.
`reloadCoreRuntime` swaps one tool file or the instructions file.
It ignores test files.
It throttles reloads within 250 ms per name.
A running agent keeps its captured deps.
Hosts build a fresh agent between turns to apply reloads.
`createReloadableAgent` in the CLI does that swap through `snapshot()` and `resume()`.

New tool files need an entry in `TOOL_EXPORTS`.
Without it, watch mode cannot reload that tool.
Add the export name when you add the tool.

## Tests to run

```
bun test packages/core/src/agent
bun test packages/core/src/tools
bun test packages/core/src/context
bun run check
bun run boundaries
```

Loop changes need `invariants.test.ts` and `agent.test.ts` green.
Tool changes need `tools.test.ts` green.
Approval changes need `approval.test.ts` green.
