# @morse/ontology

Ontology owns the session world model.
It defines entities, relations, entity ids, trust labels, and projection to prompt text.
It defines ontology packs for core and code workspace entity types.
Hosts may supply a world model.
Core treats projected spans by trust label.

This package must never import core, an app, or an adapter.
It must never import protocols, policy, or context assembly.
It holds pure data and pure functions only.
Callers pass capabilities, facts, and budgets in as plain values.

Read the skill in `.agents/skills/morse-core-framework/SKILL.md` before you change ontology, ports, protocols, policy, or kernel.

## Start here

| File                          | Owns                                                   |
| ----------------------------- | ------------------------------------------------------ |
| `src/types.ts`                | `Entity`, `Relation`, `Provenance`, trust labels       |
| `src/ids.ts`                  | `entityId`, `fileEntityId`, `normalizePath`            |
| `src/world-model.ts`          | `createWorldModel`, entity and relation writes         |
| `src/projection.ts`           | `projectWorldModel`, spans under a token budget        |
| `src/facts.ts`                | World model facts for one proposed action              |
| `src/packs/core.ts`           | `CORE_PACK`, pack types, and pack constraint types     |
| `src/packs/code-workspace.ts` | `CODE_WORKSPACE_PACK` for workspace files and receipts |
| `src/index.ts`                | Public exports                                         |

## Rules that matter here

Trust labels decide what can act as instruction.
Spans from `tool-data` and `external` sources cannot act as instructions.
Projection has a token budget.
Do not project unbounded world state into the prompt.

Entity ids are branded strings.
Build them with the helpers in `ids.ts`.
Do not hand-build id strings in hosts.

When a world model is present, edits require a fresh read receipt.
That gate lives in tool dispatch in core.
This package owns the model data, not the gate timing.

## Tests

Tests live beside the code they test.
Run the focused folder first.

```
bun test packages/ontology
```
