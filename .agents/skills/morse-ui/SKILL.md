---
name: morse-ui
description: Use when you change theme tokens, tones, glyphs, spinner frames, CSS variables, text layout, context or credit bars, timeline geometry, markdown parsing, or tool call presentation data in packages/ui.
---

# morse ui

Read `packages/ui/README.md` first.
UI owns presentation data.
Hosts paint.
UI imports no other `@morse` package.
That rule keeps both renderers on one visual system.

## Themes are data

Theme roles live in `src/theme.ts`.
Roles include accent, text, diff added, diff removed, prompt border, warning, and error.
Colors attach to roles.
Components read roles.
Components never hardcode hex values.

Modes are dark, light, and auto.
`THEMES` holds dark and light token sets.
`resolveTheme` picks the active theme.
`paintRole` turns a role into a styled string for a host.
`bg256` and `fg256` map colors to 256-color output.
`contrastRatio` and `relativeLuminance` support auto mode checks.

The light background is white ash `#f4f3ef`.
The same value must hold across Ink styles, CSS variables, and raw output.
A change in one place only is a bug.
Search all three before you commit a color change.

Unknown theme tokens are ignored.
Old saved themes still load.
Do not throw on an unknown token.

CSS variables build from tokens in `src/css.ts`.
`cssVariables` emits the variable map.
Hosts that render CSS and hosts that render Ink must agree.
Test both paths for token changes.

## Glyphs and width

Glyph specs live in `src/glyphs.ts`.
`GLYPHS` is the registry.
`glyphWidth` and `isSingleCellGlyph` state cell widths.
Spinner frames live there too.

Every glyph must pass the font gate.
Run `bun check-font.ts (removed)` after a glyph change.
A missing glyph shows as a tofu box on user machines.
That failure is user visible and hard to debug after release.

Width rules matter more than looks.

- Emoji and CJK occupy two cells.
- Measure with grapheme clusters.
- Code units give wrong widths.
- Broken width breaks layout at narrow sizes.

Test layout at 80 columns and at 60 columns.
The folder path must stay readable at 60 columns.
The context meter hides at 0 percent.
It shows above 0.

## Markdown

Parsing lives in `src/markdown` with a public face in `src/text.ts`.
`parseMarkdown` handles complete text.
`parseMarkdownStreaming` handles partial text.
Output is blocks and spans.
Blocks are plain serializable data.
Hosts paint blocks in Ink, CSS, or plain text.

Parser rules.

- Streaming and one-shot agree on closed constructs.
- Unclosed fences stay open in streaming mode.
- Tables report alignment and cell text.
  Hosts own column width.
- Links, references, emphasis, and code spans nest by the spec tests.
- Snake case underscores are not emphasis.

The harness script checks the streaming match across a corpus.
Run `bun apps/cli/src/tui/test-harness/verify-markdown-streaming.tsx` after parser changes.
It renders through Ink as well as checking block data.
A data-only pass can still paint wrong.

## Tool presentation

Tool display data lives in `src/tools`.
Specs name how each tool reads.
Groups cluster consecutive calls.
Details carry expanded content.
Summaries carry the one line under a call.

Core owns tool truth.
This folder owns reading order.
A wrong result belongs in core or an adapter.
A confusing line belongs here.

Summary order matters.
Put path, count, command, or exit code first.
Hosts cut long output.
The first line must still inform after the cut.

New core tool means new spec here.
Hosts fall back to a plain label without one.
Add the spec and tests instead of shipping the fallback.

## Bars and layout helpers

Context bar math lives in `src/context-bar.ts`.
Credit band math lives in `src/credit-bar.ts`.
Progress cells live in `src/progress-bar.ts`.
Timeline rail geometry lives in `src/timeline.ts`.
Todo helpers live in `src/todo.ts`.
Format helpers live in `src/format.ts`.

These files are pure functions over numbers and strings.
Keep them pure.
No terminal reads.
No clock reads.
Hosts pass terminal size in.

Minimum widths are constants, not guesses.
`MIN_TERMINAL_WIDTH` and rail widths come from tests.
Change them with a narrow terminal check.

## Tones

Tone roles live in `src/tones.ts`.
`Line` and `Span` are the painted text units hosts share.
`toneColor` and `toneRole` map content to tone.
Keep tone names semantic.
Success, warning, and error tones must survive theme changes.
Color alone must not carry meaning where a glyph can carry it.

## Tests to run

```
bun test packages/ui
bun check-font.ts (removed)
bun apps/cli/src/tui/test-harness/verify-markdown-streaming.tsx
bun run check
bun run boundaries
```

Theme changes need light and dark checks.
Glyph changes need the font gate.
Markdown changes need the streaming harness.
