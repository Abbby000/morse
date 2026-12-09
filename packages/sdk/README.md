# @morse/sdk

`@morse/sdk` is the embed API for morse.
A host application creates an agent, opens a session, sends text, and consumes events.
The kernel runs in the host process in this topology.
No socket is required.
No client surface is required.

## Who this is for

- Bot builders who run an agent inside a chat or webhook process.
- CI job owners who run a reviewer or fixer as a build step.
- IDE integration authors who embed the agent in an editor extension.
- Notebook and test harness authors who drive a scripted or real endpoint from a script.

## Slice 2c status

Slice 2c wires the SDK host builders onto the real core kernel host builder.
`embedHost` and `localHost` build a host with `createKernelHost` from `@morse/core/kernel`.
Each builder takes the kernel host deps.
`serverHost` is the exception.
It builds no local kernel host.
Its factory returns a client HTTP endpoint that dials a remote server at `baseUrl`.
The deps carry one execution seam.
The seam is either a built `KernelProcess` under `kernel` or a scripted `runTurn`.
The remaining deps are the session handler seams from core.
They include `backend`, `eventsFrom`, `createSessionId`, `now`, and the approval and capability hooks.

`src/endpoint.ts` no longer defines a local `KernelHost` interface.
It re-exports the core `KernelHost` type from `@morse/core/kernel`.
The SDK keeps its own `TransportKind` values.
They are `"embed"`, `"local"`, and `"server"`.
The exported `toCoreTransport` helper maps them to the core transport names.
The mapping is `embed` to `embed`, `local` to `socket`, and `server` to `http-sse`.
The core embed endpoint is returned as the client `SessionEndpoint` by structural typing.
No cast is used.
A `tsc` run against the repo config reports no errors in the SDK sources from this slice.

There is no compatibility shim for the Slice 2b handler shape.
`embedHost(handler)` no longer exists.
`localHost` and `serverHost` no longer return an injected factory.

## Embed topology shape

1. The host supplies kernel host deps with a `kernel` or a `runTurn` seam.
2. The host creates an agent with `createMorseAgent`.
3. The host opens a session with `openSession` and passes `cwd` plus `grants`.
4. The host calls `send(text)` for each user turn.
5. The host subscribes with `events(callback)` and keeps the returned unsubscribe function.
6. The host calls `close()` when the work is done.

```ts
import { createMorseAgent, embedHost, openSession } from "@morse/sdk";

const agent = createMorseAgent({
  createEndpoint: embedHost({
    runTurn: async ({ text }) => {
      console.log("turn:", text);
    },
  }),
  tools: [{ name: "read" }],
});
const session = await openSession(agent, {
  cwd: "/workspace",
  grants: ["session:write"],
});
const unsubscribe = session.events((event) => {
  console.log(event.seq, event.type);
});
await session.send("refactor src/foo.ts");
unsubscribe();
await session.close();
```

See `examples/embed-bot/README.md` for a complete offline version with a scripted `runTurn`.

### Who owns host start and stop

The endpoint factory from `embedHost` creates its kernel host lazily on first use.
It starts the host on that first call.
Later calls return the same endpoint.
The factory never stops the host.
No stop handle escapes the factory.
Treat an `embedHost` host as process lifetime.

A caller who passes a `host` to `createMorseAgent` gets the same lazy start.
The agent factory starts the host on first use and then asks for the endpoint.
The caller owns `stop()` for a host it created.
Call `host.stop()` after the last session closes.
`session.close()` closes one session.
It does not stop the host.

`localHost` starts its socket host lazily on first use in the same way.
The socket server and the kernel host behind it stay owned by the starter handle.
`LocalHost.start()` resolves that handle.
`LocalHost.stop()` stops it.
The handle closes the client endpoint, the socket server, and the kernel host in that order.
A plain `EndpointFactory` cannot stop any of them.
Call `stop()` after the last session closes.

`serverHost` starts nothing locally.
Its factory creates a client HTTP endpoint on first use and reuses it after that.
Unsubscribing events or closing endpoint streams aborts local streams only.
It never stops the remote server.
The caller owns the remote server lifecycle.
In this repo that owner starts it with `startKernelHttpHost` from `@morse/server` in `apps/server/src/kernel-http-host.ts`, or with `createMorseServer`, and calls that handle's `stop()` when the work is done.

## Public API

- `createMorseAgent(options)` returns a `MorseAgent`.
  The options carry either a `createEndpoint` factory or a `host` with an optional `transport`.
  The options also carry `tools`.
  Each tool is a minimal `ToolDescriptor` with a `name` string.
  The tool list is copied at creation time and carried into every `session.create` request.
  The host path lazily starts the host on first endpoint creation.
- `openSession(agent, options)` creates a session through the endpoint.
  It sends a JSON-RPC 2.0 `session.create` request with `cwd`, `grants`, and `tools` params.
  The create result must carry `sessionId` and `lastSeq`.
  A result with `seq` instead of `lastSeq` is also accepted for scripted handlers written against Slice 1.
  The options carry `cwd` and `grants`.
  The returned `MorseSession` exposes `sessionId`, `cwd`, `send(text)`, `events(callback)`, and `close()`.
  `events(callback)` returns an unsubscribe function.
  `close()` is idempotent.
  Endpoint rejections and protocol error responses propagate to the caller.
  `send` after `close` rejects with `SessionClosedError`.
- `embedHost(deps)` returns an endpoint factory.
  The deps are `KernelHostDeps` from `@morse/core/kernel`.
  The factory lazily creates the kernel host and starts it on first use.
  Every later call returns the same embed endpoint.
- `localHost(deps)` returns a `LocalHost` factory over the same kernel deps plus a loopback listen address.
  The deps carry `host` and `port` for the socket server.
  They default to `127.0.0.1` and an ephemeral port.
  The transport is TCP on loopback.
  It is not a unix socket.
  `replayFromSeq` passes through to the socket server.
  Construction does not throw and does not listen.
  The first factory call starts the socket host lazily through `startSocketHost` from `@morse/adapters-local`.
  Every later call returns the same endpoint.
  The old `socketPath` field is removed.
  It never named a live listener.
  Callers pass `host` and `port` instead.
- `serverHost(deps)` returns an endpoint factory over the client HTTP transport.
  `deps.baseUrl` is required.
  Construction throws a `TypeError` when it is missing or empty.
  `deps.token` rides as the bearer token on every request when set.
  `deps.fetchFn` replaces the global `fetch` when set.
  The factory lazily creates one client HTTP endpoint on first use.
  Every later call returns the same endpoint.
  The endpoint speaks to the remote server routes for session create, turn submit, event streams, and session close.
  No local kernel host and no local listener exist for this factory.
  The factory exposes no stop for the remote server.
  The caller who started the remote server owns its stop.
  `createEndpoint(host, "server")` is unchanged.
  It maps `server` to the core `http-sse` transport and returns `host.endpointFor("http-sse")`.
  That path works when the caller built the host with a `createHttpSseEndpoint` factory dep.
- `LocalHost.start()` resolves the `SocketHostHandle` the factory lazily starts.
  The handle carries `endpoint`, `hostname`, `port`, and `stop()`.
- `LocalHost.stop()` stops that handle.
  It is a no-op before the first start and safe to call twice.
  A plain `EndpointFactory` has no stop.
  The factory alone cannot stop the socket server or the kernel host.
  The caller who creates a `LocalHost` owns `stop()` through the handle.
- `createEndpoint(host, transport)` maps the SDK transport with `toCoreTransport` and returns the endpoint the host builds for it.
  The default transport is `"embed"`.
- `toCoreTransport(transport)` maps an SDK `TransportKind` to a core transport name.
- `KernelHost`, `KernelHostTransport`, and `KernelHostDeps` are re-exported core types.
- `UnsupportedTransportError` is re-exported from core.

The public entry point is `src/index.ts`.
It re-exports the public API only.

## Session close

The protocol `SESSION_METHODS` list includes `session.close`.
`close()` sends that method with a `sessionId` param.
The core session handler answers `session.close` idempotently.
Kernel-side per-session close behind the handler tracking remains later core work.

## Gaps

- The `ws` core transport stays separate from `serverHost`.
  `serverHost` is HTTP plus SSE only.
- The kernel HTTP starter in `apps/server` does not serve checkpoint routes.
  Storage wiring for remote sessions stays with the existing server composition.
- An `embedHost` factory exposes no stop handle for its internal host.
  Callers who need stop control build their own `KernelHost` and pass it to `createMorseAgent`.

## Tests

```
bun test packages/sdk
```

`src/hosts.test.ts` drives the full SDK path against the real kernel host with a scripted `runTurn`.
It covers factory reuse, the transport mapping, a real loopback socket run through `localHost`, and `serverHost` over an injected `fetchFn`.
The full-stack `serverHost` run over real loopback HTTP lives in `apps/server/src/kernel-http-host.test.ts`.
The SDK package cannot depend on the server app, so that test starts the kernel HTTP starter there and drives it through `serverHost`.
`src/session.test.ts` covers sessions over a fake endpoint.

No network or provider is needed.
