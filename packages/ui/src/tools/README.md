# tools

This folder builds tool call presentation data.
It turns a tool call and result into specs, groups, details, and summaries.
Hosts render that data in the classic transcript or the TUI.
This folder holds no rendering code.

## Start here

| File         | Owns                                |
| ------------ | ----------------------------------- |
| `types.ts`   | Tool presentation types             |
| `specs.ts`   | Per-tool display specs              |
| `groups.ts`  | Grouping consecutive tool calls     |
| `details.ts` | Expanded detail data for one call   |
| `summary.ts` | One line summaries for tool results |
| `index.ts`   | Public exports                      |

## Rules that matter here

Presentation data is derived data.
Core owns tool truth.
This folder owns how a call reads on screen.
A display bug usually belongs here.
A wrong result usually belongs in core or an adapter.

Keep summaries short.
Hosts cut long output at eight lines in the classic view.
Summary text must stay useful after that cut.
Put the path, count, or exit code first.

Add a new tool spec when core adds a tool.
The host views read specs by tool name.
A missing spec falls back to a plain label.
Add the spec and a test instead of relying on the fallback.

## Tests

```
bun test packages/ui/src/tools.test.ts
bun test apps/cli/src/tui/components/tool-call-model.test.ts
bun run check
```
