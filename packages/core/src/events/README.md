# events

This folder records and replays agent events for one run.
Events are the `AgentEvent` union from `../agent/types.ts`.
Hosts consume events live through `onEvent`.
This folder keeps a journal a host can replay or inspect.

## Start here

| File         | Owns                                  |
| ------------ | ------------------------------------- |
| `journal.ts` | Run journal creation and event append |
| `index.ts`   | Public exports                        |

## Rules that matter here

Event order is part of the contract.
`user_message` comes before `run_start`.
Usage events follow each model turn.
`run_complete` closes the run.
Do not emit events out of order to fix a UI glitch.
Fix the consumer instead.

The CLI records events to JSONL with `--record`.
Replay reads that file with no model call.
Session resume folds a recording back into history.
That fold is lossy.
It drops reasoning continuations, summaries, and unfinished calls.
Checkpoints through `SessionStore` are the lossless path.
Read `../ports/session.ts` before you promise lossless resume.

## Tests

```
bun test packages/core/src/events
bun test packages/core/src/agent
bun run check
```
