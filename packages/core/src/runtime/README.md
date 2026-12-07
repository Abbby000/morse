# runtime

This folder wraps filesystem and process access behind one gate.
Tools and agent code go through this module for OS access.
Host adapters implement the ports under this gate.
The gate applies sandbox policy before work starts.

## Start here

| File         | Owns                            |
| ------------ | ------------------------------- |
| `fs.ts`      | Runtime filesystem entry points |
| `process.ts` | Runtime process entry points    |
| `index.ts`   | Public exports                  |

## Rules that matter here

Go through this folder for new OS access in core.
Do not import `node:fs` or `node:child_process` in a new core file.
The one existing exception area is path resolution and watch code.
Read `../agent/runtime.ts` and `../tools/paths.ts` before you copy that pattern.

The confinement gate checks paths before reads and writes.
Process work checks sandbox policy before spawn.
A denied check returns a typed failure.
It does not throw a raw OS error at the model.

Keep this folder thin.
It routes and checks.
Adapters do the OS work.

## Tests

```
bun test packages/core/src/runtime
bun test packages/core/src/tools
bun run check
bun run boundaries
```
