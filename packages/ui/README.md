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

## Accessible themes, a11y values, and messages

- `src/themes/high-contrast.ts` exports `HIGH_CONTRAST_DARK`, `HIGH_CONTRAST_LIGHT`, and `HIGH_CONTRAST_THEMES`. Each value is a `Theme`. Surfaces pass one wherever `DARK` or `LIGHT` works today, including `paintRole`, `toneColor`, and `cssVariables`.
- `src/themes/colorblind.ts` exports `COLORBLIND_DARK`, `COLORBLIND_LIGHT`, and `COLORBLIND_THEMES`. Each value is a `Theme`. Neutral roles match the defaults. Status roles differ from the defaults so success, warning, danger, and info do not rely on a red against green pairing.
- `resolveTheme` in `src/theme/theme.ts` is the selection path for hosts that choose by mode. Pass the mode as today (`dark`, `light`, `auto`, or undefined) and add `themeSet` to the signals object. A `themeSet` of `high-contrast` or `colorblind` picks that family in the resolved mode, including the mode `auto` derives from `COLORFGBG`. Omitting `themeSet` or passing `default` returns the original `DARK` and `LIGHT` results. Hosts that already hold a `Theme` value pass it directly to `paintRole`, `toneColor`, `cssVariables`, or their theme provider and do not call `resolveTheme` for it. Validate CLI and env strings with `isThemeSetId` before passing them, as hosts already do with `isThemeMode` for the mode. TypeScript rejects an unknown literal at compile time. An unknown value that arrives past that boundary falls back to the default family.
- `src/a11y.ts` exports plain live-region attributes, label attributes, progressbar attributes, the reduced-motion token and media query, and `spinnerFrameAt`. The TUI consumes the streaming live region, labels, and spinner flag. A future web surface spreads the same values as DOM attributes.
- `src/i18n/en.ts` exports `enMessages` with the `MessageKey` and `MessageCatalog` types derived from it. Shared approval, loading, reconnecting, and unknown-event surfaces in the TUI and a future web surface read strings by key from this catalog. A later locale fills the same `MessageCatalog` record.

## Tests

```
bun test packages/ui
bun scripts/check-font.ts
bun run check
bun run boundaries
```
