# markdown

This folder parses markdown into renderer neutral blocks and spans.
Hosts paint the blocks.
This folder never paints terminal output itself.
Streaming parse and one-shot parse must produce the same blocks for complete input.

## Start here

| File            | Owns                                                       |
| --------------- | ---------------------------------------------------------- |
| `types.ts`      | `MarkdownBlock`, span types, parse options                 |
| `block.ts`      | Block level parsing                                        |
| `inline.ts`     | Inline spans inside a block                                |
| `emphasis.ts`   | Bold and italic spans                                      |
| `links.ts`      | Link spans                                                 |
| `references.ts` | Reference links and labels                                 |
| `lexical.ts`    | Shared lexical helpers                                     |
| `index.ts`      | Public exports (`parseMarkdown`, `parseMarkdownStreaming`) |

## Rules that matter here

Mid-stream input is partial markdown by definition.
Streaming output for a closed construct must match one-shot output.
A test exists for that match across many sources.
Run it after any parser change.

Keep blocks serializable data.
Hosts, tests, and replay all read the same shapes.
Do not store host component types in blocks.

Tables need width care in hosts.
This folder reports alignment and cell text.
The host decides column widths.

## Tests

```
bun test packages/ui/src/markdown packages/ui/src/markdown.test.ts
bun apps/cli/src/tui/test-harness/verify-markdown-streaming.tsx
bun run check
```

The streaming check is a harness script, not a test file.
Run it with `bun` as shown above.
