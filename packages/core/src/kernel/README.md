# kernel

This folder owns run state and kernel events.
The kernel is a small state machine for one run.
Hosts observe transitions.
Hosts do not drive the loop step by step.

## Start here

| File               | Owns                                          |
| ------------------ | --------------------------------------------- |
| `types.ts`         | `KernelState`, `KernelEvent`, `KernelPhase`   |
| `create-kernel.ts` | `createKernel`, transition checks             |
| `process.ts`       | Run process steps used by kernel wiring       |
| `host.ts`          | `createKernelHost`, embed endpoint, lifecycle |
| `index.ts`         | Public exports                                |

## Rules that matter here

Illegal transitions fail fast.
The agent uses kernel phase to reject a second concurrent run.
`running` and `awaiting_tool` both mean busy.
Do not add a second busy flag in the agent.

Keep the kernel free of IO.
It holds state and validates transitions.
The agent loop does the work.
Events tell hosts what changed.

Read `.agents/skills/morse-core-framework/SKILL.md` before you add a phase or an event.
A new event type is a compile error in exhaustive host switches.
That cost is intended.

## Tests

```
bun test packages/core/src/kernel
bun test packages/core/src/agent
bun run check
```
