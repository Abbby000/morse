# Upgrade scorecard: flows

30 new, 30 baseline of 30 target patches.

| ID  | Patch                                                                | Evidence                                                        | Status   |
| --- | -------------------------------------------------------------------- | --------------------------------------------------------------- | -------- |
| F01 | agent event to state reducer                                         | `apps/cli/src/tui/state/state.ts::reduce`                       | baseline |
| F02 | settle live run into transcript                                      | `apps/cli/src/tui/state/state.ts::settleRun`                    | baseline |
| F03 | streaming text folding                                               | `apps/cli/src/tui/state/state.ts`                               | baseline |
| F04 | live tool group grouping                                             | `apps/cli/src/tui/live-grouping.test.tsx`                       | baseline |
| F05 | transcript selection                                                 | `apps/cli/src/tui/state/state.ts::selectTranscript`             | baseline |
| F06 | transcript window                                                    | `apps/cli/src/tui/terminal/viewport.ts`                         | baseline |
| F07 | viewport offset                                                      | `apps/cli/src/tui/terminal/viewport.ts`                         | baseline |
| F08 | page up and page down                                                | `apps/cli/src/tui/input/keys.ts`                                | baseline |
| F09 | mouse wheel scroll                                                   | `apps/cli/src/tui/shell/index.ts`                               | baseline |
| F10 | run phase state                                                      | `apps/cli/src/tui/types.ts`                                     | baseline |
| F11 | approval effect                                                      | `apps/cli/src/tui/types.ts::Effect`                             | baseline |
| F12 | approval coordinator pending map                                     | `apps/cli/src/tui/approval.ts`                                  | baseline |
| F13 | approval pattern memory                                              | `apps/cli/src/approve.ts::matchesAny`                           | baseline |
| F14 | connect bridge                                                       | `apps/cli/src/tui/shell/index.ts`                               | baseline |
| F15 | connect view merge                                                   | `apps/cli/src/tui/shell/index.ts`                               | baseline |
| F16 | onConnectChange reload                                               | `apps/cli/src/tui/shell/index.ts`                               | baseline |
| F17 | session meta flow                                                    | `apps/cli/src/tui/types.ts::SessionMeta`                        | baseline |
| F18 | onSessionChange callback                                             | `apps/cli/src/tui/shell/index.ts`                               | baseline |
| F19 | run summary event                                                    | `apps/cli/src/tui/state/state.ts`                               | baseline |
| F20 | notice line                                                          | `apps/cli/src/tui/state/state.ts::notice`                       | baseline |
| F21 | error line                                                           | `apps/cli/src/tui/state/state.ts`                               | baseline |
| F22 | status line                                                          | `apps/cli/src/tui/state/state.ts::statusLine`                   | baseline |
| F23 | openConnect state                                                    | `apps/cli/src/tui/state/state.ts::openConnect`                  | baseline |
| F24 | setConnectBusy state                                                 | `apps/cli/src/tui/state/state.ts::setConnectBusy`               | baseline |
| F25 | connect command routing                                              | `apps/cli/src/tui/shell/index.ts`                               | baseline |
| F26 | slash parse                                                          | `apps/cli/src/tui/input/slash.ts`                               | baseline |
| F27 | command registry                                                     | `apps/cli/src/tui/input/commands.ts`                            | baseline |
| F28 | effect dispatch                                                      | `apps/cli/src/tui/shell/index.ts`                               | baseline |
| F29 | agent event subscription                                             | `apps/cli/src/tui/shell/index.ts`                               | baseline |
| F30 | session restore on boot                                              | `apps/cli/src/agents.ts`                                        | baseline |
| F31 | monotonic transcript ids replace random collisions                   | `apps/cli/src/tui/ids.ts::makeId`                               | done     |
| F33 | entering busy clears the stale connect message                       | `apps/cli/src/tui/state/state.ts::setConnectBusy`               | done     |
| F34 | run_start returns the viewport to the live tail                      | `apps/cli/src/tui/state/state.ts::reduce`                       | done     |
| F35 | settled transcript is bounded in a long session                      | `apps/cli/src/tui/state/state.ts::MAX_SETTLED_ITEMS`            | done     |
| F36 | finishing a run clears the stale slash menu                          | `apps/cli/src/tui/input/index.ts::finishRun`                    | done     |
| F37 | effect batches are split by a pure boundary                          | `apps/cli/src/tui/state/effects.ts::takeEffects`                | done     |
| F38 | regression test locks the approval phase through effect drain        | `apps/cli/src/tui/shell/use-effects.ts::useEffects`             | done     |
| F39 | regression test locks a single active run                            | `apps/cli/src/tui/shell/use-run.ts::run`                        | done     |
| F40 | regression test locks a usable overlay after a rejected mutation     | `apps/cli/src/tui/shell/use-connect-commands.ts::mutateConnect` | done     |
| F41 | connect view update survives a failed agent reload                   | `apps/cli/src/tui/shell/use-connect-commands.ts::reloadAgent`   | done     |
| F42 | run cancellation settles as cancelled once                           | `apps/cli/src/tui/shell/use-run.ts::run`                        | done     |
| F43 | regression test locks theme effects without agent reload             | `apps/cli/src/tui/shell/use-effects.ts::drainEffects`           | done     |
| F46 | run summaries respect the settled transcript cap                     | `apps/cli/src/tui/state/state.ts::appendSettled`                | done     |
| F47 | run_complete clears stale slash and approval state                   | `apps/cli/src/tui/state/state.ts::reduce`                       | done     |
| F48 | settleRun clears the active tool id                                  | `apps/cli/src/tui/state/state.ts::settleRun`                    | done     |
| F49 | usage deltas clamp token totals at zero                              | `apps/cli/src/tui/state/state.ts::reduce`                       | done     |
| F50 | a new tool call clears a stale approval banner                       | `apps/cli/src/tui/state/state.ts::reduce`                       | done     |
| F51 | regression test locks viewport on compaction                         | `apps/cli/src/tui/state/state.ts::reduce`                       | done     |
| F52 | regression test locks notice settling streaming text                 | `apps/cli/src/tui/state/state.ts::notice`                       | done     |
| F53 | regression test locks theme across status lines                      | `apps/cli/src/tui/state/state.ts::statusLine`                   | done     |
| F54 | run summaries report tokens seen in usage events                     | `apps/cli/src/tui/state/state.ts::reduce`                       | done     |
| F55 | starting a run clears approval and connect overlays                  | `apps/cli/src/tui/shell/use-run.ts::startRunState`              | done     |
| F56 | finishing a run resets the interrupt window                          | `apps/cli/src/tui/shell/use-run.ts::endRunState`                | done     |
| F57 | failed and denied calls keep their own settled group                 | `apps/cli/src/tui/state/state.ts::groupSettledToolCalls`        | done     |
| F58 | regression test locks step after a connect message                   | `apps/cli/src/tui/state/state.ts::setConnectMessage`            | done     |
| F59 | closing connect drops queued connect effects                         | `apps/cli/src/tui/state/state.ts::closeConnect`                 | done     |
| F60 | a user denial marks the call denied                                  | `apps/cli/src/tui/state/state.ts::applyToolResult`              | done     |
| F61 | terminal phases stop usage events from counting turns                | `apps/cli/src/tui/state/state.ts::reduce`                       | done     |
| F62 | regression test locks accumulated usage on continuation              | `apps/cli/src/tui/state/state.ts::reduce`                       | done     |
| F32 | tool results bind by call identity instead of the newest active call | `apps/cli/src/tui/state/state.ts::applyToolResult`              | done     |
