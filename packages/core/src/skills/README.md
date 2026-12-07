# skills

This folder owns skill parsing and selection in core.
A skill is a markdown file with frontmatter.
Hosts find skill files on disk.
Core parses them, registers them, and selects which ones enter the prompt.

## Start here

| File          | Owns                                               |
| ------------- | -------------------------------------------------- |
| `types.ts`    | `Skill`, skill id types                            |
| `parse.ts`    | `parseSkill`, frontmatter to typed skill           |
| `registry.ts` | `createSkillRegistry`, lookup by id                |
| `select.ts`   | `selectSkills`, `skillInstructions` for the prompt |
| `index.ts`    | Public exports                                     |

## Rules that matter here

Parse external text at this boundary.
Bad frontmatter fails parse with a clear error.
Do not let raw markdown shape leak into the registry.

Selection decides which skill text enters instructions.
Unselected skills cost no prompt tokens.
Keep selection deterministic.
The same inputs must select the same skills in the same order.

The CLI loads skill files from disk in `apps/cli/src/skills.ts`.
Core never reads the filesystem for skills.
That split keeps core testable with in-memory skill values.

## Tests

```
bun test packages/core/src/skills
bun test apps/cli/src/skills.test.ts
bun run check
```
