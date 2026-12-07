# protocols

This folder owns session and execution protocol types.
The session protocol frames commands and events between a surface and a backend.
The execution protocol frames actions that pass the policy gate.
Validation and handshake negotiation live here.
No transport lives here.

Read `docs/adr/0001-session-protocol.md` before you change framing.
Read `.agents/skills/morse-core-framework/SKILL.md` for the deep rules.

## Start here

| File               | Owns                                                           |
| ------------------ | -------------------------------------------------------------- |
| `session.ts`       | `PROTOCOL_VERSION`, `SESSION_METHODS`, request and event types |
| `execution.ts`     | `PEP_STEPS`, `ExecutionRequest`, `createExecutionRequest`      |
| `schema.ts`        | `validateEnvelope`, `validateEvent`, JSON-RPC error codes      |
| `handshake.ts`     | `negotiate`, SemVer handshake and profile checks               |
| `local-backend.ts` | Local backend over the session protocol                        |
| `index.ts`         | Public exports                                                 |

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
