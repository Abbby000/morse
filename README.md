# morse_code

A 4-tool coding agent harness in TypeScript. pi-agent style loop, four tools (`read`, `edit`, `bash`, `list`), OpenAI Codex backend authenticated with your ChatGPT login.

Status: scaffold plus design. See `docs/design.md` for the contract.

## Layout

- `packages/core` (`@morse/core`) — agent loop, Codex OAuth provider, the four tools.
- `packages/cli` (`@morse/cli`, bin `morse`) — interactive terminal session built on core's public API.

## Commands

| Command         | Does                                             |
| --------------- | ------------------------------------------------ |
| `bun run check` | Type-check all packages (`bun check`, all cores) |
| `bun run fmt`   | Format everything (`bun fmt --write`)            |
| `bun run test`  | Run tests (`bun test`)                           |
| `bun run dev`   | Run the CLI under watch mode                     |
| `bun run build` | Compile the CLI to a single executable           |
