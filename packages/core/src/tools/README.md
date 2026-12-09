# tools

This folder owns the seven built in tools.
The tools are `read`, `edit`, `write`, `search`, `list`, `bash`, and `expand`.
One list in `index.ts` holds all seven tools.
The registry and the model payload both derive from that list.

Read the skill in `.agents/skills/morse-core-agent/SKILL.md` before you add or change a tool.

## Start here

| File          | Owns                                                    |
| ------------- | ------------------------------------------------------- |
| `index.ts`    | `TOOLS` list, `defineTool`, registry, `toolDefinitions` |
| `read.ts`     | Numbered line reads, paging, binary refusal             |
| `edit.ts`     | Exact-string replacements, EOL and BOM restore          |
| `write.ts`    | Whole file writes, EOL and BOM preservation             |
| `search.ts`   | Literal content search and file name glob search        |
| `list.ts`     | Tree listing without following links                    |
| `bash.ts`     | Shell runs through the approval gate and runner port    |
| `expand.ts`   | Reads back output capped at dispatch, by ref or range   |
| `paths.ts`    | `resolveInside` cwd containment                         |
| `textfile.ts` | BOM, EOL, and binary detection                          |
| `traverse.ts` | Directory walks that do not follow links                |

## Rules that matter here

Each tool has one Zod schema.
The schema builds the JSON schema for the model.
The same schema validates arguments at dispatch.
Bad arguments become a tool result the model can correct.

File tools resolve every path through `resolveInside`.
Paths outside `cwd` are refused.
Broken links and links out of `cwd` are refused.
`edit` fails all writes if one match fails.
`search` skips binary files and hidden entries by default.
`bash` uses an argument array, never `shell: true`.
`bash` asks through `ToolContext.approve` unless every segment is read-only.

## Add a tool

1. Add one file in this folder.
2. Add one `defineTool(...)` entry to `TOOLS` in `index.ts`.
3. Add the export name to `TOOL_EXPORTS` in `../agent/runtime.ts`.
4. Add tests in `tools.test.ts` or a focused test file.

Step 3 matters for hot reload.
Without it, `--watch` cannot swap the new tool file.

## Tests

```
bun test packages/core/src/tools
bun run check
```

`tools.test.ts` pins the tool names and count.
A count change must update that test on purpose.
