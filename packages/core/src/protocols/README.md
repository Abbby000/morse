# protocols

This folder owns the session handler, client, backends, links, and transport runtime.
The pure protocol types (`session`, `execution`, `schema`, `handshake`, `async-tool`, `socket-frames`) now live in `@morse/protocol`.
The core index re-exports the pure surface from `@morse/protocol`.
The session protocol frames commands and events between a surface and a backend.
The execution protocol frames actions that pass the policy gate.
Transport framing (NDJSON over a byte-stream peer) lives here;
listeners live in hosts and adapters.

Read `docs/adr/0001-session-protocol.md` before you change framing.
Read `.agents/skills/morse-core-framework/SKILL.md` for the deep rules.

## Start here

| File                    | Owns                                                   |
| ----------------------- | ------------------------------------------------------ |
| `local-backend.ts`      | Local backend over the session protocol                |
| `session-handler.ts`    | `SessionProtocol` dispatch over backend + kernel seams |
| `session-client.ts`     | Demux client over a byte-stream peer                   |
| `session-links.ts`      | Tap/borrow/delegate link registry with grant ceilings  |
| `transport-socket.ts`   | NDJSON attach between handler and byte-stream peer     |
| `approval-responder.ts` | Pending-approval decision registry                     |
| `index.ts`              | Public exports                                         |

## Rules that matter here

The outer envelope is JSON-RPC 2.0.
Objects travel as newline-delimited JSON.
Method names that start with `rpc.` are reserved.
Application protocol version lives in the handshake result.
It does not live in the `jsonrpc` member.

Validate at the boundary only, in `schema.ts`.
Internal code uses trusted types after validation.
`createExecutionRequest` refuses a request with no allowing policy decision.
Do not frame mutating work without that decision.

Golden transcripts in `evals/fixtures/` pin the envelope.
A field rename must fail that test on purpose.

## Tests

```
bun test packages/core/src/protocols
bun test evals/golden-transcripts.test.ts
bun run check
```
