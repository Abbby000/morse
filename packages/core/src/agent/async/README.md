# agent/async

Async tool calling runtime (A5 seed). Types and boundary validation live in
`packages/core/src/protocols/async-tool.ts`; this folder owns behavior.

| File              | Owns                                                                 |
| ----------------- | -------------------------------------------------------------------- |
| `scheduler.ts`    | Idempotent handles, concurrency classes, timeout/cancel, events    |
| `scheduler.test.ts` | Scheduler behavior tests                                           |

Not implemented yet: steering (steer mailbox), persistence across restarts,
dispatch integration in the agent loop. Handles are in-memory only.
