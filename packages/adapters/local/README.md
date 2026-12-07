# @morse/adapters-local

This adapter owns OS mechanism.
It owns filesystem access, process spawning, platform detection, and the file session store.
It imports core types only.
It holds no agent policy.
Core decides policy.
This package runs it.

Read the skill in `.agents/skills/morse-adapters/SKILL.md` before you change shell execution or path handling.

## Start here

| Task              | Read first                             |
| ----------------- | -------------------------------------- |
| Filesystem        | `src/fs.ts` (`nodeFileSystem`)         |
| Shell choice      | `src/platform.ts` (`resolveShell`)     |
| Command execution | `src/runner.ts` (`spawnCommandRunner`) |
| Session files     | `src/session-store.ts`                 |

The public entry is `src/index.ts`.
It exports `nodeFileSystem`, `resolveShell`, `shellInvocation`, `spawnCommandRunner`, and `createFileSessionStore`.
It also exports the `localAdapter` object with every local slot filled.

## How to change code here

Branch on platform in `src/platform.ts` only.
Other files call `resolveShell()` and use the result.
On Windows, shell search is Git Bash first, then PowerShell.
Test the fallback on the machine you have.
Say which platform you tested.

Commands run through an argument array.
Never use `shell: true` for a tool command.
Abort must kill the child process.
On Windows, abort kills the process tree.

The file session store writes checkpoints with atomic replace.
Keep that property when you change serialization.

## Tests

```
bun test packages/adapters/local
bun run check
bun run boundaries
```
