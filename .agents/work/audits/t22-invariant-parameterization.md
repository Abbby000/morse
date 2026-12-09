# T22: parameterize invariant 13 over PEP sources

## Status

Done. `packages/core/src/agent/invariants.test.ts` is the only file changed (working tree; nothing staged).

## What changed

`describe("invariant 13: adapters cross the same policy gate")` now runs one loop over two PEP sources with identical probes and assertions:

| Source        | Denying PEP                            | Allowing PEP                           |
| ------------- | -------------------------------------- | -------------------------------------- |
| `code-sourced` | hand-written deny-all PEP              | hand-written allow-all PEP             |
| `pack-sourced` | `constraintPep(allowAll, [closedPack])` | `constraintPep(allowAll, [openPack])`   |

`closedPack` carries the existing `checkpoint-first` requires constraint; `openPack` is the same pack with no constraints. Per source:

- a write is denied, the error contains `denied by policy`, and no file is created (`<source>-denied.txt`);
- a write is allowed and the file exists (`<source>-allowed.txt`).

File names are unique per source, so the two sources cannot interfere.

## New test names

- `a denying code-sourced policy stops a built-in tool too`
- `an allowing code-sourced policy lets the same write through`
- `a denying pack-sourced policy stops a built-in tool too`
- `an allowing pack-sourced policy lets the same write through`

## Coverage preservation

- Textual `test(` occurrences in the file: 23 before, 23 after (the loop keeps two `test(` calls, now expanding to four runtime tests).
- No invariant was deleted and no assertion was weakened; deny probes gained the shared `denied by policy` assertion.

## Command output

```
$ bun test packages/core/src/agent/invariants.test.ts
bun test v1.4.4 (38afee6c8)

 25 pass
 0 fail
 55 expect() calls
Ran 25 tests across 1 file. [3.05s]
```

NUL scan of the edited file: 0 NUL bytes.

## Blockers

None.
