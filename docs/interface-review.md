# Interface review: the interactive TUI

This review measures what a person sees in the `morse` TUI, fixes the defects it
found, and records the evidence for both states.

## What was measured

No artifact in the repository defines the 3.2/10 figure. I treated it as a UX
score for the Ink interface and made the measurement reproducible:

- `scripts/verify-interface.ts` drives the real `MorseTui` component in a fake
  TTY, replays Ink's raw ANSI output onto an 80x24 grid, and checks properties a
  person can see: ordering, duplication, live progress, the run summary, block
  indentation, narrow-width fit, approval choices, error recovery, and help
  alignment.
- The screen model is `packages/cli/src/tui/screen.ts`. Ink writes diffs, not
  full frames, so replaying those diffs is what makes a full-screen assertion
  possible.
- Run it with `bun scripts/verify-interface.ts --screens`. Exit code is 0 only
  when every check passes.

Baseline before the change: **4/10 checks**.
After the change: **10/10 checks**.

Both runs are saved: `.audit/interface-before.txt` and
`.audit/interface-after.txt`.

## Defects and fixes

| Defect                                                                                                                               | Change                                                                                                                     |
| ------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------- |
| The session header repeated the folder and model that the status bar already showed.                                                 | Removed `Header` from the live frame. The status bar is the single source of path, model, and context.                     |
| The welcome block repeated the shortcut hints that the status bar already showed.                                                    | Welcome now describes the tool; shortcuts live only in the status bar.                                                     |
| A running turn had no visible phase, spinner, or timer. `Composer` supported `phase`/`startedAt`, but `shell.tsx` never passed them. | Wired `state.run.phase` and `state.run.startedAt` into `Composer`, which renders `PhaseIndicator`.                         |
| The run summary dropped turns and elapsed time, and started with an orphan separator.                                                | `runSummaryText` now renders turns, tokens in/out, duration, and context on one line under a success glyph.                |
| Assistant and tool blocks started at column zero.                                                                                    | Added a two-column gutter to assistant text, tool groups, and the run summary.                                             |
| A multi-line notice (the help list) put a marker on the first row only, so `/reset` was indented differently from `/help` onward.    | Multi-line notices share one gutter with no inline marker. Single-line warnings and errors keep the `!` marker.            |
| At 0% context the status bar drew an empty green meter, and at 60 columns the folder collapsed to `~/Do…_code`.                      | The meter appears only above 0%. The path gets a fixed readable budget so `~/Documents/morse_code` survives at 60 columns. |
| The idle hint led with the less common `alt+enter`.                                                                                  | Idle hint order is `enter send · alt+enter newline · /help`. The narrow-width fallback still keeps `alt+enter newline`.    |

## Before and after

Idle, 80 columns, before:

```
|────────────────────────────────────────────────────────────────────────────────
| morse ~/Documents/morse_code                                              luna
|
|Welcome — morse is ready
|enter to send · esc clears input · /help · /status · /theme
|
|────────────────────────────────────────────────────────────────────────────────
|❯ Type a message…
|────────────────────────────────────────────────────────────────────────────────
| ~/Documents/morse_code · luna · ctx ────────── 0%            alt+enter newline
```

After:

```
|
|Welcome — morse is ready
|Morse edits files here and asks before running commands.
|
|────────────────────────────────────────────────────────────────────────────────
|❯ Type a message…
|────────────────────────────────────────────────────────────────────────────────
| ~/Documents/morse_code · luna · ctx 0%  enter send · alt+enter newline · /help
```

Running, before (no phase, no spinner, no timer):

```
|
| add a --json flag to the doctor command
|
|I'll read the argument parser, then wire the flag through.
|────────────────────────────────────────────────────────────────────────────────
| morse ~/Documents/morse_code                                              luna
|
|⏵ Read 1 file · 0.0s  ctrl+t show
|
|────────────────────────────────────────────────────────────────────────────────
|❯
|────────────────────────────────────────────────────────────────────────────────
| ~/Documents/morse_code · luna · ctx ────────── 0% ctrl+c stop · again within …
```

After:

```
|
| add a --json flag to the doctor command
|
|  I'll read the argument parser, then wire the flag through.
|
|  ⏵ Read 1 file · 0.0s  ctrl+t show
|
|────────────────────────────────────────────────────────────────────────────────
|❯                                                                ✻ thinking 0.0s
|────────────────────────────────────────────────────────────────────────────────
| ~/Documents/morse_code · luna · ctx 0%     ctrl+c stop · again within 1s quits
```

Completed, before (summary has no turns or elapsed time):

```
|Done. The flag is wired through and the parser test passes.
| · ctx 12% · 1.2k in / 340 out
|────────────────────────────────────────────────────────────────────────────────
| morse ~/Documents/morse_code                                              luna
```

After:

```
|  Done. The flag is wired through and the parser test passes.
|
|  ✔ 1 turn · 1.2k in / 340 out · 4.2s · ctx 12%
|
|────────────────────────────────────────────────────────────────────────────────
|❯ Type a message…
|────────────────────────────────────────────────────────────────────────────────
| ~/Documents/morse_code · luna · ctx █───────── 12%           alt+enter newline
```

Narrow terminal, 60 columns, before (folder name is cut in the middle):

```
| ~/Do…_code · luna · ctx ────────── 0%    alt+enter newline
```

After:

```
| ~/Documents/morse_code · luna · ctx 0%   alt+enter newline
```

Help, before (first row shifted by the warning marker):

```
| ! /reset                      clear the conversation
|/help                       show these commands
```

After:

```
| /reset                      clear the conversation
| /help                       show these commands
```

## Tests added

Component tests in `packages/cli/src/tui/components/glyphs.test.tsx`:

- The status bar omits the meter at 0% and draws it above 0%.
- The run summary reports turns, tokens, duration, and context.
- A multi-line notice keeps every row in one gutter.

Driven TUI tests in `packages/cli/src/tui/tui.test.tsx`:

- The idle frame names the folder once, shows `/help` once, and hides the meter.
- A running turn shows its phase and elapsed time at the composer.
- A completed run reports turns, tokens, and elapsed time on the real screen.

## Gates

All run from the repository root after the change:

| Command                                   | Result                                               |
| ----------------------------------------- | ---------------------------------------------------- |
| `bun test`                                | 333 pass, 0 fail, exit 0                             |
| `bun check`                               | no type errors in 143 files, exit 0                  |
| `bun run boundaries`                      | `boundaries ok`, exit 0                              |
| `bun run build`                           | bundle 836 modules, compile `dist/morse.exe`, exit 0 |
| `bun packages/cli/src/tui/verify-tui.tsx` | 13 probes, exit 0                                    |
| `bun scripts/verify-interface.ts`         | 10/10 checks, exit 0                                 |

## Limits

- The screen grid is a model, not a terminal emulator. It covers the cursor
  moves, erases, and wraps Ink emits; it does not model alternate screens or
  terminal-specific glyph widths.
- The checks encode this review's rubric. They are reproducible, but another
  reviewer may weigh the same screens differently.
- The 3.2/10 figure remains unverified. The numbers here are the baseline and
  result on the rubric above.
