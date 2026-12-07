# Session protocol framing

**Status.** Proposed.

## Context

The file `.agents/documentation/ARCHITECTURE.md` requires one versioned JSON envelope at lines 376 to 380.
The envelope must not depend on the transport.
The file `Interaction Surfaces One Foundation, Many Tranches.md` requires a handshake at lines 56 to 77.
It also requires resume from a sequence number.
It also requires a policy ceiling.
No protocol interface exists today.
This decision fixes the framing before any surface or backend is built.

## Decision

Use JSON-RPC 2.0 objects as the outer envelope.
The objects are request, response, and notification objects.
Carry the objects as newline-delimited JSON over a local socket.
Reserve method names that start with `rpc.` as the specification requires.
Put the application protocol version in the handshake result.
Do not put the version in the JSON-RPC `jsonrpc` member.
Compare versions with SemVer 2.0.0 rules.
Validate command and event payloads with JSON Schema at the boundary only.
Negotiate surface capabilities with an MPL-style profile object.
The profile declares `protocolVersion`, `approve` mode, and `policyCeiling`.

## Why JSON-RPC 2.0

The [JSON-RPC 2.0 specification](https://www.jsonrpc.org/specification) states four useful properties.
The specification is transport agnostic.
It is usable over sockets.
It defines request and response objects.
It defines notifications as requests without `id`.
It reserves `rpc.` method names.
Those properties match the architecture requirement.
No new framing format is needed.
The specification was read on 2026-12-03.
The specification was updated on 2013-01-04.

## Why SemVer 2.0.0

The [SemVer 2.0.0 specification](https://semver.org/spec/v2.0.0.html) defines three levels.
MAJOR means an incompatible API change.
MINOR means backward compatible functionality.
PATCH means a backward compatible bug fix.
The runtime can evaluate those rules.
The function `Bun.semver.satisfies` is already used in `scripts/verify-stack.ts` at lines 45 to 46.

## Why JSON Schema

The [JSON Schema reference](https://json-schema.org/understanding-json-schema/reference/type) defines the basic types.
It also defines the `required`, `properties`, `items`, and `format` keywords.
Those keywords validate envelopes.
Validation stays at the boundary.
Internal code uses trusted types.
That rule follows boundary discipline in Stack Grounding.

## Considered options

- **MCP.** Not adopted as the base framing. Capability negotiation stays attractive for future tool adapters. The [MCP specification](https://modelcontextprotocol.io/specification/2026-07-28/basic) for version 2026-07-28 was checked against the official pages. A later adapter may take MCP as an input. The stdio transport comes first. Revisit MCP in ADR-0003 when a tool adapter needs it.
- **LSP style capability negotiation.** The pattern stays attractive for surfaces. The [LSP 3.18 specification](https://microsoft.github.io/language-server-protocol/specifications/lsp/3.18/specification/) was checked against the official pages. LSP is not adopted as the base protocol or capability model. A later read-only bridge may consume language features and diagnostics. The profile object in this ADR captures the same idea in a small local form.
- **Custom JSON envelope.** Rejected. A custom envelope would duplicate error codes. It would duplicate request correlation. JSON-RPC 2.0 already defines both.

## Consequences

Commands and events must have stable method names.
Peers match on those names.
Error codes -32700 to -32000 keep their specification meaning.
Application errors use codes outside that reserved range.
A client must send a handshake before any command.
A version mismatch must close the connection with a structured error.
Golden transcripts in `evals/fixtures/` pin the envelope.
A field rename then fails a test.

## Verification before adoption

MCP 2026-07-28 and LSP 3.18 were checked against their official specifications.
Neither is adopted as the base session protocol.
Both options meet the second condition.
A future adoption still needs the first condition for the version it uses.
Slice B-05 is complete only when each option meets one condition.
The first condition is a citation against an official specification for the version used.
The second condition is a documented non-adoption with the reason in this ADR.
