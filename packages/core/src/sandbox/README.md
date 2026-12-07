# sandbox

This folder defines the sandbox port.
Core defines the policy types.
The local adapter enforces the policy for filesystem and process access.
Core itself is not sandboxed.
Tools run with host permissions unless a host applies a sandbox policy.

## Start here

| File        | Owns                                                                      |
| ----------- | ------------------------------------------------------------------------- |
| `types.ts`  | `SandboxPolicy`, path and process check types                             |
| `policy.ts` | `OPEN_POLICY`, `checkPath`, `checkCommand`, `checkNetwork`, `checkLimits` |
| `index.ts`  | Public exports                                                            |

## Rules that matter here

`OPEN_POLICY` allows everything.
Hosts that need limits supply a stricter policy in `Deps.sandbox`.
File tools pass the policy to `resolveInside`.
The local runner passes the policy to process spawn.

Do not claim a jail from policy types alone.
A jail exists only when a host adapter enforces it.
Docs must name the enforcing adapter.
The base instructions still state that nothing is sandboxed by default.

## Tests

```
bun test packages/core/src/sandbox packages/core/src/tools
bun test packages/adapters/local
bun run check
```
