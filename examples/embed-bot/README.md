# Embed bot example

This example shows the embed topology with a scripted `runTurn`.
The example runs offline.
No network call is made.
No provider credential is needed.
The real core kernel host runs in process.
`embedHost` builds a kernel host from `@morse/core/kernel` and returns its embed endpoint through a lazy factory.

## Walkthrough

```ts
import { createMorseAgent, embedHost, openSession } from "@morse/sdk";

const turns: string[] = [];

const agent = createMorseAgent({
  createEndpoint: embedHost({
    runTurn: async ({ text }) => {
      turns.push(text);
    },
    createSessionId: () => "demo-session",
    now: () => "2026-12-09T00:00:00.000Z",
  }),
  tools: [{ name: "read" }],
});

const session = await openSession(agent, {
  cwd: "/workspace",
  grants: ["session:write"],
});

const unsubscribe = session.events((event) => {
  console.log(event.seq, event.type, event.sessionId);
});

await session.send("summarize the README");
unsubscribe();
await session.close();
console.log("turns:", JSON.stringify(turns));
console.log("session:", session.sessionId);
```

## What to notice

- `embedHost` takes kernel host deps.
  The deps carry exactly one execution seam.
  This example passes a scripted `runTurn`.
  A real host passes a built kernel or a `runTurn` that drives a model.
- The factory creates and starts the kernel host on first use.
  Later factory calls return the same endpoint.
  `createMorseAgent` accepts that factory through the `createEndpoint` option.
- `createSessionId` and `now` are session handler seams from core.
  They make the run deterministic.
- The `tools` option carries minimal tool descriptors.
  Each descriptor has a `name` string.
  The descriptors travel with the `session.create` request params.
- `openSession` takes the agent plus `cwd` and `grants`.
- `events` subscribes before `send` in this walkthrough.
  The subscription receives the turn events the kernel emits during `send`.
- The returned unsubscribe function stops delivery.
- `close` ends the session through a `session.close` request.
  A second `close` call would return without a second request.
- The factory owns no stop call.
  The host it built internally runs for the process lifetime.
  A caller who needs `host.stop()` control builds a `KernelHost` with `createKernelHost` and passes it to `createMorseAgent` instead.

## Measured output

The block above was extracted to a scratch file inside `packages/sdk`, run with `bun run`, and typechecked with `tsc --strict`.
The import resolved through the `@morse/sdk` self-reference from inside `packages/sdk`.
The scratch file was deleted after the run.

```
2 turn.accepted demo-session
3 turn.completed demo-session
turns: ["summarize the README"]
session: demo-session
```

## Run the real tests

The executable proof for this API shape is the SDK test suite.

```
bun test packages/sdk
```

`src/hosts.test.ts` drives this same path against the real kernel host.
It covers the full create, send, events, and close flow with a scripted `runTurn`.
It also covers factory reuse and the transport mapping.
