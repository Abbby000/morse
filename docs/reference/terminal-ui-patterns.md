# Terminal UI patterns

Production terminal agents use the patterns in this file for rendering, icons, and color.
The patterns are starting points for the morse TUI redesign.
They are not a spec to copy.
Check each pattern against the target terminal.
Check each pattern against the font gate in `check-font.ts (removed)`.

Sources are public write-ups and package docs.
Details drift as terminals and packages change.
Treat exact version numbers and glyph lists as a snapshot.

## Renderer

A React tree can map onto a custom terminal DOM.
The reconciler turns JSX into box, text, and virtual-text nodes.
A flexbox engine does layout.
Rendering runs as a pipeline.
The pipeline builds the tree, measures it, lays it out, diffs it, and emits ANSI.

Two output modes matter.

- Inline mode appends lines and scrolls the terminal. It suits an append-only transcript.
- Fullscreen mode paints a fixed grid. It repaints changed cells. It suits a live dashboard with a composer and a status bar.

Fullscreen mode wants a cell-level diff.
A frame should emit only the cells that changed.
Double-buffering the previous frame makes that diff cheap.
A short render throttle, around 16 milliseconds, keeps a spinner smooth.
The throttle must not flood the terminal.

Synchronized output wraps a frame in `ESC[?2026h` and `ESC[?2026l`.
The terminal holds the frame until it is complete.
A partial paint never shows.
Alt screen (`ESC[?1049h`) keeps the session off the scrollback.
SGR mouse (`ESC[?1003h`) enables hover and click.
OSC 8 carries hyperlinks.

State lives in a small external store.
The view reads the store through `useSyncExternalStore`.
The store keeps the tree out of React state.
A reload can swap the renderer without remounting.

## Icons and glyphs

Draw icons as text in the cell buffer.
Do not ship image assets.
Do not require a Nerd Font.
A missing glyph becomes a tofu box.
Every glyph must pass the font gate.

Useful glyph groups are listed below.

| Purpose      | Glyphs                  |
| ------------ | ----------------------- |
| Spinner      | `✻ ✽ ✢ ✶ ✳`             |
| Tool marker  | `⏺ ⎿ ❯`                 |
| Status       | `✔ ✘ ✓ ✗ ● ○ ◉ ◯ ⚠`     |
| Braille dots | `⠋ ⠙ ⠹ ⠸ ⠼ ⠴ ⠦ ⠧ ⠇ ⠏`   |
| Box borders  | `╭ ╮ ╰ ╯ ─ │ ├ ┤ ┬ ┴ ┼` |
| Blocks       | `█ ▌ ▐ ░ ▒ ▓`           |

Intern each glyph as a cell with a precomputed width.
Emoji and CJK occupy two cells.
Measure them with grapheme clusters.
Do not measure them with code units.
Inline images have no place in a text transcript.
Render a text placeholder instead.

## Color and themes

Accept a range of color inputs.
Let the terminal pick the closest level.
A color value can be `#rrggbb`, `#rgb`, `rgb(r,g,b)`, `ansi256(n)`, or a named ANSI color.
Detect the terminal level.
Clamp the color to truecolor, 256-color, or none.

Intern style codes.
Repeated text then does not re-emit the same escape sequence.
Cache style transitions between the previous cell and the next.

Themes are data, not code.
Store themes as JSON.
Use a base set such as dark, light, daltonized variants for color blindness, and an ANSI-only variant.
Tokens name roles, not colors.
Roles include accent, text, diff added, diff removed, prompt border, warning, and error.
A theme that names a role survives a palette change.
Ignore unknown tokens.
An old theme then still loads.

## Terminal capabilities

A terminal session should work without configuration.
Unicode coverage decides how polished it looks.
Prefer terminals with 256-color or truecolor.
Prefer alt screen, synchronized output, and SGR mouse.
A keyboard protocol extension helps with modified keys such as Shift+Enter.

Under tmux, passthrough and extended-keys settings are required.
The outer terminal features must reach the inner terminal.
Test under tmux.
Do not test only in a bare terminal.

## What this means for morse

The append-only renderer in `apps/cli/src/render.ts` already fits inline mode.
The Ink TUI under `apps/cli/src/tui/shell/` is a fullscreen view.
It benefits most from a cell diff and a bounded frame rate.
It also benefits from a theme token layer.
The file `apps/cli/src/tui/theme.tsx` is the start of that token layer.

Run the font gate before you adopt a pattern.
Render a frame in the target terminal.
A pattern that looks right in one terminal and broken in another is not done.
