# policy

This folder owns the policy enforcement point types.
The policy enforcement point decides whether an action may dispatch.
Hosts and adapters supply the decision maker.
Core owns the shape of the decision and the dispatch gate.

## Start here

| File       | Owns                                                                  |
| ---------- | --------------------------------------------------------------------- |
| `types.ts` | `PolicyEnforcementPoint`, `PolicyEvaluation`, `PolicyEvaluationInput` |
| `index.ts` | Public exports, including `dispatch` wiring                           |

## Rules that matter here

No decision means no dispatch.
`dispatch` returns the execution request only on an allowing decision.
It returns null otherwise.
Do not add a second gate beside this one.
Two gates drift apart.

The execution protocol in `../protocols/execution.ts` frames the request.
This folder decides.
That folder carries the request to the gate.
Keep decision logic out of the framing types.

Adapters register at this point.
The runtime and tools ask this point before mutating work.
Read receipts, capabilities, and sandbox checks feed the decision.
They do not replace it.

## Tests

```
bun test packages/core/src/policy
bun test packages/core/src/protocols
bun run check
```
