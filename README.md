# morse

A 4-tool coding agent harness in TypeScript. A pi-agent style loop, four tools (`read`, `edit`,
`bash`, `list`), and the OpenAI Codex backend authenticated with your existing ChatGPT login.

See `docs/design.md` for the contract and the measurements behind it.

## Requirements

- [Bun](https://bun.sh) 1.4 or newer.
- A Codex login. Run `codex login` once. The harness reads `%USERPROFILE%\.codex\auth.json`,
  refreshes the token when it is stale, and writes back only when the provider rotates it.

## Layout

- `packages/core` (`@morse/core`) — the agent loop, the Codex OAuth token source, the model
  catalog, the stream-only provider, compaction, and the four tools.
- `packages/cli` (`@morse/cli`, bin `morse`) — the terminal session, built only on core's public
  API. The package `exports` map keeps core internals unimportable, so the boundary is enforced by
  the resolver.

## Installing it globally

```
cd packages/cli
bun link
```

Then, from any project, `bun link @morse/cli`. That puts `morse` in `~/.bun/bin`, which needs to be on
your PATH. After that, `morse` runs in any directory and works on the files there, the same way `codex`
does. The linked build always runs your current source, so there is nothing to rebuild after an edit.

## Using it

```
morse "fix the failing test in src/parse.test.ts"   # one task
morse                                               # interactive session
morse --models                                      # the live catalog for your account
morse --model luna --think high "add a test for the parser"
morse --record session.jsonl "add a test for the parser"
morse --replay session.jsonl                        # re-render a recorded session, no model call
morse --reasoning "add a test for the parser"       # show the model's reasoning
```

In the session, `/reset` starts a fresh conversation and `/exit` leaves. The first Ctrl+C aborts
the running task and the second exits.

The output is a stable transcript: one line per tool with the argument you care about, a dim
summary of what it produced, the answer, and a status line with the turn count, token use, and
elapsed time. Nothing is redrawn, so scrolling back always shows the real history.

When a session grows past the model's context window, the harness summarizes the older part into a
handover note instead of dropping it, so the agent keeps the facts it needs and the paths it
touched.

## Font

morse is drawn for Geist Mono. Every glyph it renders is verified against the font, because a
missing glyph becomes a tofu box and quietly breaks the layout.

```
bun run scripts/check-font.ts          # verify the installed Geist Mono
bun run scripts/check-font.ts other.ttf # verify any other font
```

Get Geist Mono from <https://vercel.com/font>, install it, and point your terminal at it. The font
is installed per user on Windows, under `%LOCALAPPDATA%\Microsoft\Windows\Fonts`. A WezTerm config
and a VS Code terminal setting are in the README of this repository's setup notes.

## Approvals

`morse` asks before running any command that can execute code. A command runs on its own only when
every segment of it is a known read-only command, so `ls`, `cat`, and `grep` never prompt, while
`bun`, `node`, `python`, `git`, and anything else ask first. Chained commands are checked segment
by segment, so `ls && rm -rf dist` still asks.

When it asks, you can allow the command once, allow that exact command for the rest of the session,
or deny it. A denied command is reported back to the model, so it can pick a different approach
instead of retrying. `--yes` allows everything, for a run you trust.

## Hot reload

`morse --watch` watches the sources of both packages and swaps in whatever changed, without
restarting the session and without losing the conversation.

- Change the prompt, a tool, the provider, the model catalog, or the renderer. The new code is in
  effect from the next turn.
- The renderer is replaced, never restarted. The turn count, the timing, and the transcript stay
  exactly where they were, and nothing on screen is redrawn.
- A file that fails to load is reported and the code that is already running stays in place.
- The compiled `morse.exe` has no sources to watch, so the flag reports that and does nothing.

## Commands

| Command                          | Does                                                      |
| -------------------------------- | --------------------------------------------------------- |
| `bun run check`                  | Type-check all packages (`bun check`, all cores)          |
| `bun run fmt`                    | Format everything (`bun fmt --write`)                     |
| `bun run test`                   | Run tests (`bun test`)                                    |
| `bun run dev`                    | Run the CLI under watch mode                              |
| `bun run build`                  | Compile the CLI to `dist/morse.exe`                       |
| `bun run scripts/verify-auth.ts` | Prove auth and the model catalog against the real account |

## Gates

`lefthook.yml` runs on every commit and blocks it when a check fails: type errors, failing tests,
format drift, and any staged file over 50KB.
