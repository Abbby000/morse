# @morse/protocol

This package owns the wire contract between a host and a client.
It owns pure types, schemas, validation, the session event envelope, and protocol errors.
It imports zod only.
It imports no core runtime code, no app code, and no adapter code.

The session protocol frames commands and events between a surface and a backend.
The execution protocol frames actions that pass the policy gate.
Validation and handshake negotiation live here.
NDJSON event framing lives here.
Listeners and transports live in hosts and adapters.

## Slice 1 state

Slice 1 copies the pure protocol files from `packages/core/src/protocols`.
The originals in core stay in place and stay authoritative until Slice 2 lands.
Slice 2 runs in a quiet tree and performs the move.
Slice 2 replaces the core files with a re-export shim.
Slice 2 migrates callers in core, connect, server, and cli to import from `@morse/protocol`.
Slice 2 deletes the shim in the same wave.
Slice 2 also wires the shared manifests.
This slice touches no shared manifest.

The copied files are `session.ts`, `execution.ts`, `schema.ts`, `handshake.ts`, `socket-frames.ts`, and `async-tool.ts`.
`errors.ts` copies the `MorseError` shape from core agent errors.
It adds the `retryable` field the protocol error model requires.
The `SessionEvent` envelope already lives in `session.ts`.
This slice adds no separate events module.
A typed event union is later work.

Files that stay in core are the handler, the transport attach, the local backend, the session client, the approval responder, and the session link registry.
Those files hold runtime state or drive a byte-stream peer.
They are not pure types and schemas.

## Tests

Tests live beside the code they test.

```
bun test packages/protocol
```
