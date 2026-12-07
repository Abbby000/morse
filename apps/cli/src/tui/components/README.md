# components

This folder owns painted TUI views.
Components read state and props.
Components render Ink output.
Components hold no agent logic and start no runs.

## Start here

| File                                  | Owns                          |
| ------------------------------------- | ----------------------------- |
| `transcript.tsx`                      | Chat transcript blocks        |
| `composer.tsx`                        | Input box and phase indicator |
| `chrome.tsx`                          | Status bar                    |
| `approval.tsx`                        | Approval prompt view          |
| `tool-group.tsx`                      | Grouped tool calls            |
| `tool-call-view.tsx`                  | One tool call row             |
| `tool-diff.tsx`                       | Edit diff view                |
| `tool-call-model.ts`                  | Tool call view model          |
| `markdown.tsx`                        | Markdown block painting       |
| `connect.tsx`                         | Connect provider setup views  |
| `phase.tsx`, `spinner.tsx`            | Run phase and spinner         |
| `todo-pane.tsx`, `timeline-rail.tsx`  | Todo pane and timeline rail   |
| `code-highlight.ts`, `table-width.ts` | Highlighting and table widths |

## Rules that matter here

Theme tokens come from `@morse/ui`.
Do not hardcode hex colors in a component.
Glyphs come from `@morse/ui` as well.
Every glyph must pass the font gate.

The status bar is the one place for path, model, and context.
Do not repeat those facts in a header block.
The welcome block describes the tool only.
Shortcuts live in the status bar and `/keys`.

Tool blocks use a two-column gutter.
Multi-line notices share one gutter with no inline marker.
Single-line warnings keep the `!` marker.

## Tests

```
bun test apps/cli/src/tui/components
bun test apps/cli/src/tui/tui.test.tsx
bun scripts/check-font.ts
bun run check
```
