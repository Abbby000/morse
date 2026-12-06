# @morse/ui

UI owns shared terminal presentation data.
It owns theme tokens, glyphs, text layout, markdown parsing, and tool call presentation.
Hosts render the data.
UI imports nothing from another `@morse` package.

Read the skill in `.agents/skills/morse-ui/SKILL.md` before you change themes, glyphs, or markdown blocks.

## Start here

| Task                    | Read first                                  |
| ----------------------- | ------------------------------------------- |
| Themes and colors       | `src/theme.ts`, then `src/tones.ts`         |
| CSS variables           | `src/css.ts`                                |
| Glyphs and spinner      | `src/glyphs.ts`                             |
| Markdown blocks         | `src/text.ts`, then `src/markdown/index.ts` |
| Tool call presentation  | `src/tools/index.ts`                        |
| Context and credit bars | `src/context-bar.ts`, `src/credit-bar.ts`   |
| Timeline rail           | `src/timeline.ts`                           |
| Format helpers          | `src/format.ts`                             |

The public entry is `src/index.ts`.
The package also exports subpaths such as `./theme`, `./markdown`, and `./tools`.
Read `package.json` for the full subpath list.

## Subfolders

- [markdown](src/markdown/README.md) parses markdown into renderer neutral blocks and spans.
- [tools](src/tools/README.md) builds tool call presentation data for hosts.

## How to change code here

Add theme roles in `src/theme.ts`.
Do not hardcode hex colors in host components.
Hosts read tokens by role, such as accent, text, warning, and error.

Keep markdown output neutral.
Hosts decide how to paint blocks and spans.
Streaming parse and one-shot parse must agree.
Test both paths when you change the parser.

Every glyph must pass the font gate.
Run `bun scripts/check-font.ts` after a glyph change.

## Tests

```
bun test packages/ui
bun scripts/check-font.ts
bun run check
bun run boundaries
```
