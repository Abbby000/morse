# @morse/core

Core owns the agent.
It owns the turn loop, tools, context, compaction, approvals, checkpoints, and port types.
Hosts supply every capability through `deps`.
Core holds no adapter code.
Core never imports an app or an adapter.

Read the skill in `.agents/skills/morse-core-agent/SKILL.md` before you change the loop or tools.
Read the skill in `.agents/skills/morse-core-framework/SKILL.md` before you change ports, protocols, policy, kernel, or ontology.

## Start here

| Task                   | Read first                                                  |
| ---------------------- | ----------------------------------------------------------- |
| Agent loop             | `src/agent/agent.ts`, then `src/agent/types.ts`             |
| Tools                  | `src/tools/index.ts`, then the one tool file                |
| Context and compaction | `src/context/assemble.ts`, then `src/context/compaction.ts` |
| Approvals              | `src/agent/approval.ts`, then `src/ports/approval.ts`       |
| Model choice           | `src/agent/model-selection.ts`                              |
| Hot reload             | `src/agent/runtime.ts` (`CoreRuntime`)                      |
| Checkpoints            | `src/agent/checkpoint.ts`, then `src/ports/session.ts`      |

The public entry is `src/index.ts`.
The package `exports` map lists each public subpath.
Do not import a file through an unlisted subpath.

## Subfolders

Each subfolder has its own README.
Read the subfolder README before you edit files there.

- [agent](src/agent/README.md) owns the loop and shared agent helpers.
- [capabilities](src/capabilities/README.md) owns grants and capability checks.
- [context](src/context/README.md) owns context assembly and compaction planning.
- [events](src/events/README.md) owns run event recording and replay.
- [kernel](src/kernel/README.md) owns run state and kernel events.
- [ontology](src/ontology/README.md) owns the session world model and trust labels.
- [policy](src/policy/README.md) owns the policy enforcement point types.
- [ports](src/ports/README.md) owns the interfaces hosts implement.
- [prompt](src/prompt/README.md) owns the system prompt builder.
- [protocols](src/protocols/README.md) owns session and execution protocol types.
- [providers](src/providers/README.md) owns the scripted provider for tests.
- [runtime](src/runtime/README.md) owns filesystem and process access behind a gate.
- [sandbox](src/sandbox/README.md) owns sandbox policy types.
- [skills](src/skills/README.md) owns skill parsing, registry, and selection.
- [tools](src/tools/README.md) owns the six built in tools.
- [verify](src/verify/README.md) owns claim and evidence records.

## How to change code here

Name the data shape first.
History items, tool calls, and tool results are plain typed values in `src/agent/types.ts`.
A tool call and its result stay together as one `tool_round` history item.
Tool failures return as results.
Only auth, network, provider, and cancel failures throw `MorseError`.

Add a tool in three steps.
Add one file in `src/tools`.
Add one entry to `TOOLS` in `src/tools/index.ts`.
Add tests in `src/tools/tools.test.ts` or a focused test file.

Keep one Zod schema per tool.
That schema builds the JSON schema for the model.
The same schema validates arguments at dispatch.

## Tests

Tests live beside the code they test.
Run the focused folder first.

```
bun test packages/core/src/tools
bun test packages/core/src/agent
bun test packages/core/src/protocols
bun run check
bun run boundaries
bun run modules
```

Run `bun run docs:generate` after you change `modules.json` or `architecture.json`.
