# ontology

This folder owns the session world model.
It defines entities, relations, entity ids, trust labels, and projection to prompt text.
Hosts may supply a world model.
Core treats projected spans by trust label.

## Start here

| File             | Owns                                                           |
| ---------------- | -------------------------------------------------------------- |
| `types.ts`       | `WorldModel`, `Entity`, `Relation`, `Provenance`, trust labels |
| `ids.ts`         | `entityId`, `fileEntityId`, `normalizePath`                    |
| `world-model.ts` | `createWorldModel`, entity and relation writes                 |
| `projection.ts`  | `projectWorldModel`, `canActAsInstruction`                     |
| `facts.ts`       | World model facts for one proposed action                      |
| `index.ts`       | Public exports                                                 |

## Rules that matter here

Trust labels decide what can act as instruction.
Spans from `tool-data` and `external` sources cannot act as instructions.
Projection has a token budget.
The agent asks for a small allowance, capped in the agent loop.
Do not project unbounded world state into the prompt.

Entity ids are branded strings.
Build them with the helpers in `ids.ts`.
Do not hand-build id strings in hosts.

When a world model is present, edits require a fresh read receipt.
That gate lives in tool dispatch.
This folder owns the model data, not the gate timing.

## Tests

```
bun test packages/core/src/ontology
bun run check
```
