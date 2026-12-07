# prompt

This folder builds the system prompt string.
It takes typed sections and returns one string.
Hosts and the agent supply the sections.
This folder decides order and joining.

## Start here

| File        | Owns                                   |
| ----------- | -------------------------------------- |
| `types.ts`  | `PromptSection`, `SystemPromptInput`   |
| `system.ts` | `buildSystemPrompt`, `orderedSections` |
| `index.ts`  | Public exports                         |

## Rules that matter here

Sections are typed values, not loose strings.
Order is fixed by `orderedSections`.
A new section kind needs a type change here first.
Then update every caller that builds sections.

The base instructions live in `../agent/instructions.ts`.
This folder assembles text.
It does not own instruction content policy.

Skill text and world model projection enter instructions in the agent loop.
Read `../agent/agent.ts` before you change how those parts join the prompt.

## Tests

```
bun test packages/core/src/prompt
bun test packages/core/src/skills
bun run check
```
