# evals

This folder holds eval runners, fixtures, and fault injection tests.
Evals measure agent behavior.
Unit tests prove code behavior.
Use each tool for its own job.

## Start here

| Task                   | Read first                                          |
| ---------------------- | --------------------------------------------------- |
| Smoke eval run         | `runner.ts`                                         |
| One eval task shape    | `types.ts`, then `tasks/`                           |
| Golden transcripts     | `golden-transcripts.test.ts`, then `fixtures/`      |
| Fault injection        | `fault-injection.ts`                                |
| Fake surface harness   | `surface-harness.ts`, `surface-conformance.test.ts` |
| Agent runner for evals | `agent-runner.ts`                                   |

Run a smoke eval with `bun run eval:smoke`.
Run the full set with `bun run eval:full`.
Pass rates need repeated runs.
One run proves little about model behavior.

## How to change code here

Keep fixtures small and stable.
A golden transcript pins wire shape.
A field rename must fail a golden test.
Update the fixture only when the shape change is intended.

Fault injection tests try to break invariants.
Malformed calls, dropped streams, and killed writes belong here.
A test that weakens an invariant to pass is a failed eval.

The surface harness speaks only the public session protocol.
It holds no kernel and no agent logic.
Use it to prove a surface can work through the protocol alone.

## Tests

```
bun test evals
bun run eval:smoke
bun run check
```

The smoke run uses the scripted provider.
It needs no model backend, network, or credentials.
