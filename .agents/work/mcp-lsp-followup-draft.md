# B-05 follow-up draft: MCP and LSP verification

Status: draft for the parent session. Not an ADR. No code.
This draft does not edit `docs/adr/0001-session-protocol.md`.
The parent can copy the findings into the ADR later.

Date read: 2026-12-06.

## Why this draft exists

`docs/adr/0001-session-protocol.md` lines 61-62 say:

- MCP is not adopted as the base framing. MCP is UNVERIFIED
  against an official specification for a chosen version.
- LSP style capability negotiation is attractive. LSP is
  UNVERIFIED against an official specification for a chosen version.

Lines 78-81 say B-05 is complete only when each option is either
cited against an official specification for the version used,
or recorded as a deliberate non-adoption with a reason.

`.agents/work/slices/B-05.md` line 28 says the same:
evaluate MCP and LSP capability negotiation, and do not adopt
a standard without a cited spec.

## Versions chosen

- MCP: **2026-07-28**. This is the newest dated specification
  listed first in the official documentation index fetched for
  this draft. The previous dated version, **2025-11-25**, was
  also read, because the 2026-07-28 text treats 2025-11-25 and
  earlier as legacy revisions. The difference matters. See
  "MCP versioning" below.
- LSP: **3.18** (the spec text says `3.18.x`). The official
  landing page says: "The latest version of the LSP
  specification is version 3.18." The page lists 3.19 as
  upcoming and 3.17 as previous. 3.19 was not used here.

## Sources actually fetched

Only official spec sites were used: `modelcontextprotocol.io`
for MCP and `microsoft.github.io/language-server-protocol`
for LSP. Search result snippets alone were not relied on.
Every URL below was fetched with the fetch tool in this session.

### MCP sources fetched

- https://modelcontextprotocol.io/llms.txt
  - Official documentation index. Lists 2026-07-28 first,
    then 2025-11-25, 2025-06-18, 2025-03-26, 2024-11-05, draft.
- https://modelcontextprotocol.io/specification/2025-11-25
  - Version 2025-11-25. Overview page.
- https://modelcontextprotocol.io/specification/2025-11-25/basic
  - Version 2025-11-25. Base protocol and message shapes.
- https://modelcontextprotocol.io/specification/2025-11-25/basic/transports
  - Version 2025-11-25. stdio and Streamable HTTP transports.
- https://modelcontextprotocol.io/specification/2025-11-25/basic/lifecycle
  - Version 2025-11-25. `initialize` handshake, version and
    capability negotiation in the handshake.
- https://modelcontextprotocol.io/specification/2026-07-28/basic
  - Version 2026-07-28. Base protocol, message shapes,
    statelessness, `_meta`, JSON Schema rules, error codes.
- https://modelcontextprotocol.io/specification/2026-07-28/basic/versioning
  - Version 2026-07-28. Versioning and Compatibility page:
    per-request version, `server/discover`, extension
    negotiation, legacy interoperability, compatibility matrix.
- https://modelcontextprotocol.io/specification/2026-07-28/basic/transports
  - Version 2026-07-28. Transport overview page: bindings,
    stdio and Streamable HTTP summaries, custom transports.
- https://modelcontextprotocol.io/specification/2026-07-28/basic/transports/stdio
  - Version 2026-07-28. stdio binding in detail.

Not fetched in full for 2026-07-28: the Streamable HTTP binding
page, the schema page, and the tools/resources/prompts pages.
Statements below about 2026-07-28 Streamable HTTP are limited
to the summary on the fetched transport overview page.
Statements about tools are limited to what the fetched pages say.

### LSP sources fetched

- https://microsoft.github.io/language-server-protocol/
  - Landing page. Says the latest LSP specification is 3.18.
- https://microsoft.github.io/language-server-protocol/specifications/specification-current
  - Fetched. The content is a redirect notice to the 3.18
    specification URL below.
- https://microsoft.github.io/language-server-protocol/specifications/lsp/3.18/specification/
  - Version 3.18 (text says 3.18.x). The full specification
    page. Base protocol, header framing, message shapes,
    error codes, capabilities, and the `initialize` lifecycle
    were read from this page in this session.

Not read in depth: individual language feature methods in
3.18 (for example hover, definition, references) beyond the
fact that they exist as JSON-RPC methods with client and
server capability sections. A bridge slice would need to
read the specific methods it uses.

## 1. Findings: MCP 2026-07-28

### Message envelope

From the fetched 2026-07-28 base protocol page:

- All messages MUST follow JSON-RPC 2.0. The `jsonrpc` member
  is `"2.0"`.
- Request: `id` (string or integer, MUST NOT be `null`),
  `method` (string), optional `params` (object).
  The ID must not match another in-flight request from the
  same sender.
- Result response: same `id` as the request, and a `result`
  object. In 2026-07-28 the `result` MUST include a
  `resultType` string. `"complete"` means success.
  `"input_required"` means more client input is needed
  (multi round-trip requests). If `resultType` is absent,
  clients MUST treat it as `"complete"` for compatibility
  with earlier servers. An unrecognized `resultType` MUST
  be treated as invalid.
- Error response: `error` object with integer `code`,
  string `message`, and optional `data`. Same `id` as the
  request, except when the ID could not be read.
- Notification: `method` and optional `params`, and MUST NOT
  include an `id`. The receiver MUST NOT send a response.
- Error code ranges: standard JSON-RPC codes `-32700` and
  `-32600` to `-32603` for general failures. The range
  `-32000` to `-32099` is partitioned by MCP. Codes
  `-32020` to `-32099` are reserved for codes defined by the
  MCP specification. The fetched page lists `-32020`
  HeaderMismatch, `-32021` MissingRequiredClientCapability,
  and `-32022` UnsupportedProtocolVersion.
- MCP is stateless in 2026-07-28: a server must not rely on
  prior requests on the same connection. Every request
  carries its metadata in `params._meta`. Required per
  request: `io.modelcontextprotocol/protocolVersion` and
  `io.modelcontextprotocol/clientCapabilities`. Optional:
  `io.modelcontextprotocol/clientInfo` and
  `io.modelcontextprotocol/logLevel`. A request missing a
  required field is malformed (error `-32602`). Servers may
  include `io.modelcontextprotocol/serverInfo` in result
  `_meta`. Client and server info fields are self-reported
  and must not be used for security decisions.
- JSON Schema: default dialect is JSON Schema 2020-12 when
  `$schema` is absent. Implementations MUST support 2020-12.
- Message patterns in 2026-07-28: request/response,
  multi round-trip requests, and subscribe-and-notify.
  Servers do not initiate JSON-RPC requests in the modern
  revision; server-to-client interaction is carried in
  `input_required` results.
- Server features named on the fetched pages: tools,
  resources, prompts. Client features: elicitation.
  Sampling and roots are listed as deprecated in 2026-07-28.
  Logging is also listed as deprecated there.

### Versioning

From the fetched 2026-07-28 versioning page:

- The version is a date string, for example `"2026-07-28"`.
  It is not SemVer.
- There is no negotiation handshake in the modern revision.
  Every request declares its version in
  `_meta.io.modelcontextprotocol/protocolVersion`. On
  Streamable HTTP this is also carried in the
  `MCP-Protocol-Version` header.
- If a server does not support the requested version, it
  MUST return an `UnsupportedProtocolVersionError`
  (code `-32022`) whose `data` lists `supported` and
  `requested` versions. The client should retry with a
  mutually supported version or surface an error.
- Servers MUST implement `server/discover`. Clients MAY
  call it first to learn supported versions.
- Extensions beyond the core protocol are negotiated
  through an `extensions` field inside capabilities. The
  fetched page gives examples `io.modelcontextprotocol/ui`
  (client) and `io.modelcontextprotocol/tasks` (server).
- Legacy revisions (2025-11-25 and earlier) are different.
  From the fetched 2025-11-25 lifecycle page: the client
  sends an `initialize` request first, with
  `params.protocolVersion`, `params.capabilities`, and
  `params.clientInfo`. The server replies with its own
  `protocolVersion`, `capabilities`, and `serverInfo`.
  The client then sends a `notifications/initialized`
  notification. If the client does not support the server's
  returned version, it should disconnect.
- Interoperability is therefore a two-era problem. The
  2026-07-28 versioning page defines "modern" (2026-07-28
  and later, per-request metadata, no handshake) and
  "legacy" (2025-11-25 and earlier, `initialize` handshake),
  and gives a compatibility matrix. A modern client talking
  to a legacy-only server fails. A dual-era client must
  detect the era: on stdio it probes with `server/discover`
  and falls back to `initialize` on a non-modern error or
  timeout. A dual-era server selects its behavior from how
  the client opens.

This is the single most important MCP finding for morse:
**the current MCP version has no handshake and no session**,
while the previous current version required both. Any MCP
adapter must state which era it targets, or implement era
detection. That choice must be made in a slice, not assumed.

### Transport and framing

From the fetched 2026-07-28 transport overview and stdio pages:

- MCP messages are JSON-RPC encoded as UTF-8. The protocol
  is transport agnostic; a transport is only a binding (how
  messages are framed and delivered).
- Two standard bindings:
  1. **stdio**: newline-delimited messages over the standard
     streams of a client-launched subprocess. Each message
     is one JSON-RPC request, notification, or response,
     delimited by a newline, with no embedded newlines.
     The server MUST NOT write anything to `stdout` that is
     not a valid MCP message. It MAY write UTF-8 logs to
     `stderr`; the client SHOULD NOT treat `stderr` as an
     error signal. The client sends requests and
     notifications on `stdin` and MUST NOT send responses.
     The server MUST NOT write JSON-RPC requests to
     `stdout` in the modern revision. Cancellation is a
     `notifications/cancelled` notification with the request
     ID. Shutdown is by closing the input stream; clients
     SHOULD restart an unexpectedly exited server, because
     the protocol is stateless and in-flight requests are
     simply lost. The same newline framing works unchanged
     over other reliable byte streams (Unix sockets, TCP).
  2. **Streamable HTTP**: each message is an HTTP POST to a
     single MCP endpoint; replies arrive as a JSON object
     or a request-scoped SSE stream. (Summary from the
     fetched overview page only. The detailed 2026-07-28
     Streamable HTTP page was not fetched.)
- Custom transports MUST preserve the JSON-RPC format,
  the message patterns, and the per-request metadata model.
  Over a reliable byte stream they SHOULD reuse the stdio
  newline framing.
- For contrast, the fetched 2025-11-25 transports page
  describes Streamable HTTP in the legacy era: POST and GET
  on one endpoint, optional SSE streams, optional
  `MCP-Session-Id` session header, `MCP-Protocol-Version`
  header on subsequent requests, resumability with
  `Last-Event-ID`. Those session mechanics belong to the
  legacy era and must not be applied to 2026-07-28 without
  reading the 2026-07-28 binding page.

### Relevance to morse adapters

- In favour: the stdio framing (one JSON-RPC message per
  line, no embedded newlines) is close to the NDJSON framing
  morse already chose in ADR-0001. The envelope is the same
  JSON-RPC 2.0 family morse already uses. The value is also
  clear: MCP servers expose tools, resources, and prompts,
  which is exactly the "compatibility layer" input the
  architecture docs describe feeding morse capabilities.
- Against using MCP as the base session protocol:
  - Versioning is a date string negotiated per request (or
    rejected per request), not the SemVer handshake morse
    chose. `Bun.semver.satisfies` has no meaning here.
  - The modern revision is stateless. It has no session to
    resume, no handshake before commands, and no place for
    a morse policy ceiling. ADR-0001 needs a handshake and
    a profile object; MCP 2026-07-28 deliberately removed
    the equivalent.
  - The protocol changed shape between 2025-11-25 and
    2026-07-28 (handshake and sessions removed, `resultType`
    added, sampling/roots/logging deprecated). Pinning MCP
    means pinning an era and handling the other era.
  - Modern MCP servers do not initiate requests, so any
    morse flow that needs server-initiated input (for
    example approvals) does not map directly; it maps to
    the `input_required` multi round-trip pattern instead.

## 2. Findings: LSP 3.18

### Message envelope

From the fetched 3.18 specification page (base protocol part):

- The content part uses JSON-RPC 2.0. The spec says the
  language server protocol always uses `"2.0"` as the
  `jsonrpc` version.
- Request message: `id` (integer or string), `method`
  (string), optional `params` (array or object; the spec
  convention is object). Every processed request must send
  a response back.
- Response message: `id` (integer, string, or `null`),
  optional `result` (required on success; MUST NOT exist
  if there was an error; set to `null` when there is no
  result value), optional `error` (`ResponseError` with
  integer `code`, string `message`, optional `data`).
- Notification message: `method`, optional `params`, no
  `id`. A processed notification must not send a response.
- Batch JSON-RPC messages are not supported. Clients and
  servers must not send requests in batches.
- Methods starting with `$/` are implementation dependent:
  a receiver may ignore such a notification, and must error
  such a request with `MethodNotFound` (`-32601`).
  Cancellation uses the `$/cancelRequest` notification with
  the request ID in params; the cancelled request still
  sends a response. Progress uses the `$/progress`
  notification with a token and a value.
- Error codes: standard JSON-RPC codes `-32700`, `-32600`
  to `-32603`. Reserved range `-32099` to `-32000` includes
  the legacy `ServerNotInitialized` (`-32002`, used when a
  request arrives before `initialize`) and
  `UnknownErrorCode` (`-32001`). LSP reserves `-32899` to
  `-32800` for its own codes, for example `RequestFailed`
  (`-32803`), `ServerCancelled` (`-32802`),
  `ContentModified` (`-32801`), and `RequestCancelled`
  (`-32800`).

### Transport and framing

From the fetched 3.18 base protocol part:

- A message has a header part and a content part, like HTTP.
  Header and content are separated by `\r\n`, and because
  every header field ends with `\r\n`, two `\r\n` sequences
  always immediately precede the content.
- Header fields, written as `Name: value` and terminated
  by `\r\n`:
  - `Content-Length` (number): length of the content part
    in bytes. This header is **required**.
  - `Content-Type` (string): MIME type of the content part.
    Defaults to `application/vscode-jsonrpc; charset=utf-8`.
- The header part is ASCII encoded, including the `\r\n`
  separator.
- The content part is encoded with the charset in
  `Content-Type`, default `utf-8`, which is the only
  encoding supported right now. A receiver seeing a
  different encoding should respond with an error. Prior
  versions wrote `utf8`; receivers are recommended to treat
  `utf8` as `utf-8`.
- Example from the spec: a `Content-Length` line, a blank
  line, then one JSON-RPC object.

This framing is **not** newline-delimited JSON. A morse
adapter cannot reuse an NDJSON reader for LSP. It needs a
header parser that reads `Content-Length` bytes per message.

### Versioning and capability negotiation

From the fetched 3.18 page ("What's new", "Capabilities",
and "Initialize" sections):

- The specification version (3.18.x) groups features into a
  release and marks when each feature first appeared
  (`@since 3.18.0` tags). Compatibility is kept with
  capability flags exchanged during initialization, not with
  a version handshake.
- There is no protocol version field in the `initialize`
  request in 3.18. The old error code `unknownProtocolVersion`
  (value `1`) is deprecated, with the spec text: "This
  initialize error got replaced by client capabilities.
  There is no version handshake in version 3.0x."
- `initialize` is the first request from client to server,
  sent only once. If a request arrives before `initialize`,
  the server should error it with code `-32002`.
  Notifications before `initialize` should be dropped,
  except the `exit` notification. Until the server answers
  `initialize`, the client must not send other requests or
  notifications (narrow exceptions exist for a few window
  and telemetry messages, and progress on a token created
  in the initialize params).
- `InitializeParams` includes: `processId` (integer or
  null), optional `clientInfo`, optional `locale`,
  deprecated `rootPath`/`rootUri`, optional
  `initializationOptions`, required `capabilities`
  (`ClientCapabilities`), optional `trace`, optional
  `workspaceFolders`.
- The result is `InitializeResult`: required
  `capabilities` (`ServerCapabilities`) and optional
  `serverInfo`. After receiving it, the client sends one
  `initialized` notification before any other message.
- Capabilities are large nested objects. The client
  announces what it can do and receive; the server announces
  which features it handles (for example `textDocument/hover`
  vs `workspace/symbol`). The spec says clients should
  ignore server capabilities they do not understand. The
  protocol also supports dynamic capability registration
  (`client/registerCapability` and
  `client/unregisterCapability`).
- The protocol assumes one server serves one tool. There is
  no support for sharing one server between different tools.
- The client manages the server lifecycle: the client
  decides when to start the server process and when to shut
  it down (`shutdown` request, then `exit` notification).

### Relevance to morse adapters

- In favour: LSP is the standard way to get language
  features (hover, definition, references, symbols,
  diagnostics) from existing servers, per language, without
  morse reimplementing them. That matches the architecture
  idea of an LSP bridge feeding symbols and typecheck
  results to the world model. The capability negotiation
  pattern (rich client/server capability objects exchanged
  at `initialize`) is the same pattern ADR-0001 already
  borrows in smaller local form.
- Against using LSP as the base session protocol or as the
  morse capability model:
  - Framing differs: required `Content-Length` header plus
    `\r\n\r\n` separator, not NDJSON.
  - Versioning differs: no version handshake at all.
    Compatibility is by capability flags and `@since`
    tags. That conflicts with the morse ADR-0001 rule of
    an explicit SemVer version in the handshake result and
    a structured error on mismatch.
  - The capability trees are editor specific (text
    documents, positions, workspace folders, notebooks).
    They describe an editor-to-language-server relationship,
    not a morse surface-to-agent relationship.
  - A usable bridge needs document lifecycle handling
    (open, change, save notifications) and process lifecycle
    handling, plus position encoding agreement (the spec
    negotiates `utf-16`/`utf-8`/`utf-32` through capabilities,
    defaulting to `utf-16`). That is real adapter work, not
    a framing rename.

## Comparison with morse ADR-0001

| Aspect      | morse (ADR-0001)                                                        | MCP 2026-07-28                                                                                                                                                          | LSP 3.18                                                                                                         |
| ----------- | ----------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| Envelope    | JSON-RPC 2.0 objects                                                    | JSON-RPC 2.0, plus `resultType` in results and required `_meta` per request                                                                                             | JSON-RPC 2.0, no batch, `$/` optional methods                                                                    |
| Framing     | Newline-delimited JSON over a local socket                              | stdio: newline-delimited over subprocess streams; or Streamable HTTP (POST, JSON or SSE reply)                                                                          | Header part + content part; required `Content-Length`, `\r\n\r\n` separator, UTF-8 content                       |
| Versioning  | SemVer 2.0.0 in handshake result; mismatch closes with structured error | Date string per request in `_meta` (and HTTP header); no handshake; unsupported version returns `-32022` with supported list; legacy era used an `initialize` handshake | No version handshake. Spec version groups features (`@since`); compatibility by capability flags at `initialize` |
| Negotiation | Small profile object: `protocolVersion`, `approve`, `policyCeiling`     | Per-request `clientCapabilities`; `server/discover`; extensions map in capabilities                                                                                     | Large `ClientCapabilities` / `ServerCapabilities` trees at `initialize`; dynamic registration                    |
| Session     | Handshake before any command; resume from sequence number               | Stateless in modern revision; legacy revision had sessions                                                                                                              | One `initialize`, then `initialized`; client owns process lifecycle                                              |
| Direction   | Client commands, structured events back                                 | Modern: client sends requests/notifications; servers do not initiate requests                                                                                           | Both sides send requests and notifications                                                                       |

## 3. Recommendation

**Adopt both MCP and LSP as adapter inputs later. Adopt
neither as the morse base session protocol.**

### MCP: adopt as adapter input later, stdio first

Reasons to adopt later:

- The stdio framing and JSON-RPC envelope are already
  close to morse choices, so the adapter is a boundary
  translation, not a new stack.
- MCP is how external tools, resources, and prompts enter
  an LLM application. Without an MCP client adapter, morse
  cannot lift third-party tools into governed capabilities.
- The fetched spec is clear enough to pin: version
  `2026-07-28` for the modern form, with the legacy
  `initialize` form explicitly documented for
  interoperability.

Reasons not to adopt as the base protocol:

- Date-string per-request versioning and statelessness
  conflict with the morse handshake, SemVer comparison,
  sequence resume, and policy ceiling in ADR-0001.
- The 2025-11-25 to 2026-07-28 change removed the session
  and handshake. MCP as a base would import that churn
  into morse core framing.
- Tool safety is a host responsibility in MCP (consent,
  treat tool descriptions and annotations as untrusted).
  That belongs in the adapter and capability layer, where
  morse risk classes and policy already live, not in the
  session envelope.

### LSP: adopt as adapter input later, narrow and read-only first

Reasons to adopt later:

- Existing language servers give morse symbols, definitions,
  and diagnostics per language, which the architecture docs
  already assign to an LSP bridge.
- The capability negotiation pattern is proven and is the
  pattern ADR-0001 already mirrors in small form.

Reasons not to adopt as the base protocol or capability model:

- `Content-Length` framing, no version handshake, and
  editor-specific capability trees all conflict with
  ADR-0001 choices.
- The useful morse input is a small subset (language
  features and diagnostics). Document sync and dynamic
  registration can stay out until a slice proves it needs
  them.

If priorities force a choice, do MCP first. It unblocks
external tools. Do the LSP bridge second, only for the
language features the world model actually consumes.

## 4. Follow-up slice outlines

These are outlines for later slices. They are not started.
Each slice should keep the B-05 rule: pin the exact spec
version in the slice file before any code, and write the
failing test first.

### MCP slices

**M-1: Pin the MCP era and record golden stdio transcripts.**
Intent: decide modern-only (2026-07-28) vs dual-era
(modern plus legacy `initialize` fallback) for the first
adapter, and record request/response fixtures for
`server/discover`, `tools/list`, and `tools/call` over
stdio newline framing. Files: slice file under
`.agents/work/slices/`, transcript fixtures next to the
adapter tests when code starts. Tests first: a transcript
test that fails before the fixture exists. Acceptance:
fixtures match the fetched 2026-07-28 shapes, including
`resultType` and required `_meta` fields. Out of scope:
Streamable HTTP, server mode.

**M-2: stdio client adapter behind the existing adapter seam.**
Intent: launch an MCP server subprocess, speak one JSON
message per line on stdin/stdout, keep stdout pure, route
stderr to logs, enforce timeouts, send
`notifications/cancelled` on cancel, restart on unexpected
exit. Handle `-32022` by retrying with a supported version
or failing with a structured error. Tests first: framing
test (no embedded newlines, invalid stdout input rejected),
lifecycle test with a fake server. Out of scope: HTTP
transport, elicitation flows beyond passing `input_required`
results back as structured errors or questions.

**M-3: Lift MCP tools into morse capabilities.**
Intent: map each MCP tool to a capability with a morse
risk class, effects, and preconditions, following the
architecture rule that annotations are untrusted until a
pack author or auto-lifter attaches risk. Gate calls
through morse policy and consent. Handle `listChanged` by
re-listing tools. Tests first: tool call denied by policy,
tool list change updates the capability set. Out of scope:
resources and prompts lifting (separate slice if needed),
MCP server mode.

**M-4 (later, separate): Streamable HTTP adapter.**
Intent: only after M-2/M-3 pass. POST per message, JSON or
SSE replies, `MCP-Protocol-Version` header, auth, and the
2026-07-28 binding page read in full first. The legacy
session mechanics from 2025-11-25 must not be copied
without checking the current binding page.

**M-5 (later, separate): MCP server mode.**
Exposing morse capabilities as an MCP server is a different
direction and a different trust boundary. It needs its own
ADR slice. Not part of M-1 to M-3.

### LSP slices

**L-1: Pin LSP 3.18 and prove the framing parser.**
Intent: record golden header-plus-content transcripts
(`Content-Length` line, blank line, one JSON-RPC object)
and build the length-based reader as a tested parser.
Tests first: split reads, two messages in one chunk,
`utf8` treated as `utf-8`, wrong charset rejected. Out of
scope: any language feature methods.

**L-2: Lifecycle subset.**
Intent: `initialize` once with a minimal
`ClientCapabilities`, require `InitializeResult.capabilities`,
send `initialized`, then `shutdown` and `exit` at the end.
Requests before `initialize` return `-32002` in the fake
server test. Agree position encoding explicitly, default
`utf-16`. Tests first: lifecycle transcript against a fake
server. Out of scope: dynamic registration, notebooks,
document sync notifications.

**L-3: Read-only language feature bridge.**
Intent: expose only the features the world model consumes
(for example document symbols, definition, references,
hover, diagnostics) as morse inputs, gated by the server
capabilities returned at `initialize`. Unrecognized server
capabilities are ignored, per spec. Tests first: fake
server returning each feature result maps to the morse
world-model shape; missing capability means the feature is
absent, not an error. Out of scope: edits from a language
server (`workspace/applyEdit` and friends) until a slice
justifies them.

**L-4 (only if L-3 proves the need): Document sync.**
Intent: `textDocument/didOpen`, `didChange`, `didSave`,
`didClose` tracking so pull diagnostics and positions stay
correct. This is the slice most likely to be deferred or
dropped. Do not start it on speculatively.

## What remains unverified after this draft

- MCP 2026-07-28 Streamable HTTP binding in detail (the
  binding page was not fetched; only the overview summary
  and the legacy 2025-11-25 page were read).
- MCP tool, resource, and prompt payload schemas in
  2026-07-28 (pages not fetched). Slices M-1/M-3 must read
  them before coding.
- LSP feature methods beyond lifecycle and base protocol
  (pages read only at the table-of-contents level inside
  the single 3.18 page). Slice L-3 must read the specific
  methods it exposes.
- Whether real MCP servers in the wild speak the modern
  per-request form or the legacy handshake form. The spec
  compatibility matrix says modern-only clients fail
  against legacy-only servers, so slice M-1 must decide
  the era question with evidence, not by reading this draft.

## Suggested ADR text for the parent (not applied here)

- MCP: NOT adopted as base framing (unchanged). Verified
  against the official specification, version 2026-07-28
  (with 2025-11-25 read as the legacy revision), read on
  2026-12-06. Adopt later as a client-side tool adapter
  input, stdio first. Revisit only through slices M-1 to
  M-3.
- LSP: NOT adopted as base framing or as the morse
  capability model. Verified against the official
  specification, version 3.18, read on 2026-12-06. Adopt
  later as a narrow read-only bridge input. Revisit only
  through slices L-1 to L-3.
