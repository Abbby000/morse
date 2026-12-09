# T29 status

State: PARTIAL
Session: ses_da57

Owned files:
- packages/client/README.md (edited by me)
- packages/sdk/README.md (not edited by me, see concurrency note)

## Client README findings and fixes

Fix 1. Deleted the future conformance sentence.
Evidence: no conformance suite exists inside the client package. The suite that
exists lives outside it and does not import the client transports.
- `packages/client/src/transports/ws.ts:9-11` and `:184` confirm the WebSocket
  claim that remains (one JSON text frame per message).
- `packages/client/src/transports/http.ts:1-9` confirms the HTTP translation claim.

Fix 2. `EndpointInfo` field list now includes `protocolVersion`.
Evidence: `packages/client/src/contract.ts:16-21` defines `transport`,
optional `protocolVersion`, optional `sessionId`, and optional `capabilities`.
The old README list omitted `protocolVersion`.

Claims verified with no change:
- Entry point and exports: `packages/client/package.json:5-7`,
  `packages/client/src/index.ts:1-48`.
- Protocol re-exports unchanged: `packages/client/src/index.ts:1-7` against
  `packages/protocol/src/session.ts:11-53`.
- No other `@morse` import in client sources. Grep of `packages/client/src`
  for `@morse/` returns only `@morse/protocol`.
- Socket framing, generated numeric id, raw event frames, local cursor,
  malformed line drop: `packages/client/src/transports/socket.ts:36-54`,
  `:90-113`, `:166-208`.
- Core socket replay option and handshake handling:
  `packages/core/src/protocols/transport-socket.ts:10-12`, `:24-33`, `:61`,
  `:120-136`, `:204-205`.
- Reducer rules (drop at or below `lastSeq`, `itemId` keying, placeholder for
  unknown types, delta appends): `packages/client/src/state/reducer.ts:81-131`.
- Start-here paths all exist (glob of `packages/client/src` returns contract,
  endpoint, state, and transport files named in the table).
- Web foundation path exists: `docs/canonical/architecture/05-clients/07-web-foundation.md`.

## SDK README findings

No edits by me. A concurrent worker rewrote the `localHost` sections and the
matching code while this task ran. The final README was audited against that
new code instead of the code at task start.

Claims verified against current code:
- Entry point and exports: `packages/sdk/package.json:5-7` (only `.` export),
  `packages/sdk/src/index.ts:1-39`.
- `embedHost`, `serverHost`, lazy start, same endpoint on later calls:
  `packages/sdk/src/hosts.ts:44-66`, `:91-96`.
- `localHost` returns a `LocalHost` factory. `start()` resolves the socket
  handle lazily. `stop()` is a no-op before the first start.
  `packages/sdk/src/hosts.ts:68-89`.
- Socket handle shape and stop order (endpoint, then server, then kernel host):
  `packages/adapters/local/src/socket-host.ts:33-43`, `:187-205`.
- Deps defaults (loopback host, ephemeral port, `replayFromSeq` passthrough):
  `packages/adapters/local/src/socket-host.ts:14-26`, `:121-126`, `:161-167`.
- TCP on loopback, not a unix socket:
  `packages/adapters/local/src/socket-server.ts:1-6`.
- `startSocketHost` is exported by `@morse/adapters-local`:
  `packages/adapters/local/src/index.ts:15-18` and
  `packages/adapters/local/package.json:2`.
- `socketPath` is gone from SDK sources. Grep returns no matches.
- `serverHost` still rejects naming `http-sse`:
  `packages/sdk/src/hosts.ts:91-96` and
  `packages/core/src/kernel/host.ts:202-208`.
- Agent, session, tools, close claims:
  `packages/sdk/src/agent.ts:54-94`,
  `packages/sdk/src/session.ts:83-190`,
  `packages/protocol/src/session.ts:11-26` (`session.close` listed), and
  `packages/core/src/protocols/session-handler.ts:396-413` (idempotent close).
- Example bot path exists: `examples/embed-bot/README.md`.
- Test claims: `packages/sdk/src/hosts.test.ts:27-33` (mapping),
  `:73-84` (factory reuse), `:87-142` (real loopback socket run),
  `:146-167` (server rejection), and
  `packages/sdk/src/session.test.ts:112-304` (fake endpoint sessions).

Stale claim found, not fixed:
- The README states a `tsc` run reports no errors in SDK sources.
  A full `bunx tsc --noEmit -p tsconfig.json` run now reports an SDK error at
  `packages/sdk/src/session.test.ts:263` (fake host missing `sessionProtocol`)
  plus an unrelated error under `evals/`. The test file is outside my owned
  files, and the README was under concurrent edit, so I left both untouched.
  The other worker or a follow-up should fix the fake and then re-check.

Observation outside owned files:
- `packages/sdk/src/hosts.ts` imports `@morse/adapters-local`, but
  `packages/sdk/package.json:8-12` does not list that dependency.
- `packages/adapters/local/src/socket-host.ts:2` imports `@morse/client`, but
  `packages/adapters/local/package.json:8-10` does not list that dependency.
  Runtime resolution worked in tests. Manifest fixes belong to the code owner.

## Commands run

- `bun test packages/client packages/sdk` at baseline: 49 pass, 0 fail.
- `bun test packages/sdk` after the concurrent update: 14 pass, 0 fail.
- `bun test packages/client` final: 35 pass, 0 fail.
- `bun test scripts/docs.test.ts` final: 3 pass, 0 fail. No failure names
  either owned README.
- `bun run modules` final: modules ok (26).
- `bunx tsc --noEmit -p tsconfig.json`: fails as described above. Not caused
  by README edits.
- PowerShell reports exit code 1 on these runs because bun writes progress to
  stderr. The pass and fail counts above are from bun output.

## Gaps

- SDK README `tsc` sentence is stale until the fake host in the SDK session
  test gains `sessionProtocol`, or the sentence is corrected by its owner.
- No README was created. Both already existed.
- Client README lists no per-function transport names beyond file paths.
  That is omission, not a wrong claim, so I left it alone.
