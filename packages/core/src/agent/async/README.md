# agent/async

Async tool calling runtime (A5 seed). Types and boundary validation live in
`packages/core/src/protocols/async-tool.ts`; this folder owns behavior.

| File              | Owns                                                                 |
| ----------------- | -------------------------------------------------------------------- |
| `scheduler.ts`    | Idempotent handles, concurrency classes, timeout/cancel, events    |
| `scheduler.test.ts` | Scheduler behavior tests                                           |

Not implemented yet: persistence across restarts, dispatch integration in
the agent loop. Handles are in-memory only. Steering is implemented as a
mailbox drained by the runner at its own safe points (spec slice 4);
every accepted steer is reported via the scheduler's `onSteer` ledger hook.
