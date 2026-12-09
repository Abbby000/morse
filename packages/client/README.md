# @morse/client

Client owns the contract every surface renders against.
It owns the endpoint contract, the event store, the reducer, the selectors, and the transports.
It owns the conformance harness target.
Hosts render the state this package folds.
This package never imports the agent core package.

Slice 1 ships the contract, the store, the reducer, the selectors, and the embed transport.
Slice 2a ships the socket transport.
Slice 3 ships the HTTP plus SSE transport for browser surfaces.
The WebSocket transport ships in `src/transports/ws.ts`.
The conformance suite lands with those transports.

## Transport status

Embed is done.
Socket is done.
HTTP plus SSE is done. It lives in `src/transports/http.ts` and translates server agent events into client session events.
WebSocket is done. It lives in `src/transports/ws.ts` and carries one JSON text frame per message.

Foundation rules for web surfaces live in
`docs/canonical/architecture/05-clients/07-web-foundation.md`.

Socket framing is NDJSON.
One JSON object sits on each line.
Request frames carry a JSON-RPC `id`.
Response frames carry `jsonrpc` and correlate by that `id`.
The socket endpoint generates a numeric `id` when a request sends none.
Event frames are raw `SessionEvent` objects with no envelope.

The core socket transport has no subscribe frame.
Its server side starts replay from the attach option `replayFromSeq` in `packages/core/src/protocols/transport-socket.ts`.
`subscribe(fromSeq, onEvent)` on the socket endpoint therefore keeps a local cursor.
It delivers only events with seq above that cursor.
It drops events at or below the last delivered seq.

Malformed inbound lines are dropped.
Valid frames after a bad line still land.

The endpoint sends no handshake on connect.
`SessionEndpoint` carries no session profile to send.
The core server does not gate dispatch on the `rpc.handshake` request.
A caller that needs the handshake sends it as a request.

## Protocol types

Wire types come from `@morse/protocol`.
`SESSION_METHODS`, `isSessionMethod`, `SessionMethod`, `SessionRequest`, and `SessionResponse` are the protocol exports.
`src/index.ts` re-exports them unchanged.
Transports and the endpoint import the request and response types from `@morse/protocol` directly.
This package imports no other `@morse` package and never imports `@morse/core`.

The protocol `SessionEvent` carries the optional `itemId`.
The reducer keys items by `itemId`, so client code uses `SessionEvent`.
The public `SessionEvent` name in `src/contract.ts` is the protocol type re-exported unchanged so existing `@morse/client` consumers keep compiling.

Types that stay local are client only.
`ClientSurface` and `ClientOptions` describe a rendering surface.
`ClientState` and `ViewItem` live in `src/state/reducer.ts`.
`SessionEndpoint` and `Unsubscribe` describe the client endpoint interface.
`EndpointInfo` stays local because it names a live endpoint (`transport`, optional `sessionId`, optional `capabilities`).
That is a different concept from the protocol `SessionProfile` handshake shape (`protocolVersion`, `approve`, `policyCeiling`).

The socket transport keeps its local frame guard.
It checks a positive finite `seq` and the optional field types.
The protocol `isSessionEvent` guard alone would accept weaker frames.

## Start here

| Task                | Read first                |
| ------------------- | ------------------------- |
| Wire types          | `src/contract.ts`         |
| Endpoint factory    | `src/endpoint.ts`         |
| Event folding       | `src/state/reducer.ts`    |
| Ordered items       | `src/state/selectors.ts`  |
| Store and attach    | `src/state/store.ts`      |
| In-memory transport | `src/transports/embed.ts` |
| Public entry        | `src/index.ts`            |

## Rules that matter here

Seqs are positive.
The first event in a session is seq 1.
`lastSeq` is 0 before any event applies.

The reducer drops an event at or below `lastSeq`.
A duplicate delivery therefore changes nothing.

Items key by `itemId` when the event carries one.
Events without `itemId` append a new item.

Unknown event types fold into placeholder items.
A placeholder never throws and never blocks later events.

Delta text appends to the item text.
Other text payloads replace the item text.

## Tests

```
bun test packages/client
```
