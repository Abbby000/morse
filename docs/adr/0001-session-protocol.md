# Session Protocol framing

Status: proposed.

Context. `ARCHITECTURE.md:376-380` requires one versioned JSON envelope that is transport agnostic, and `Interaction Surfaces...md:56-77` requires a handshake, resume from a sequence number and a policy ceiling. No protocol interface exists today. This decision fixes the framing before any surface or backend is built.

Decision. Use JSON-RPC 2.0 request, response and notification objects as the outer envelope, carried as newline-delimited JSON over a local socket. Reserve method names beginning with `rpc.` as the specification requires. Put the application protocol version in the handshake result, not in the JSON-RPC `jsonrpc` member, and compare versions with SemVer 2.0.0 rules. Validate command and event payloads with JSON Schema at the boundary only. Negotiate surface capabilities with an MPL-style profile object that declares `protocolVersion`, `approve` mode and `policyCeiling`.

Why JSON-RPC 2.0. Its specification at https://www.jsonrpc.org/specification states it is transport agnostic and usable over sockets, defines request and response objects, defines notifications as requests without `id`, and reserves `rpc.` method names. Those four properties match the architecture requirement without inventing a framing format. The spec was read on 2026-12-03 (updated 2013-01-04).

Why SemVer 2.0.0. Its specification at https://semver.org/spec/v2.0.0.html defines MAJOR as incompatible API change, MINOR as backward compatible functionality and PATCH as backward compatible bug fix. `Bun.semver.satisfies` is already used by `scripts/verify-stack.ts:45-46`, so the runtime can evaluate the same rules.

Why JSON Schema. The reference at https://json-schema.org/understanding-json-schema/reference/type defines the basic types and the `required`, `properties`, `items` and `format` keywords needed to validate envelopes. Validation stays at the boundary; internal code uses trusted types, per `Stack Grounding` boundary discipline.

Considered options.

- MCP. Not adopted as the base framing. Its capability negotiation is attractive for future tool adapters, but no statement about it can be relied on here. UNVERIFIED against an official specification for a chosen version. Revisit in ADR-0003 if tool adapters need it.
- LSP style capability negotiation. The pattern is attractive for surfaces, but no statement about it can be relied on here. UNVERIFIED against an official specification for a chosen version. The profile object in this ADR captures the same idea in a small local form.
- Custom JSON envelope. Rejected. It would duplicate error codes and request correlation that JSON-RPC 2.0 already defines.

Consequences. Commands and events must have stable method names because peers match on them. Error codes -32700 to -32000 keep their specification meaning; application errors use codes outside that reserved range. A client must send a handshake before any command. A version mismatch must close the connection with a structured error. Golden transcripts in `evals/fixtures/` pin the envelope so a field rename fails a test.

Verification before adoption. MCP and LSP remain UNVERIFIED. Slice B-05 is complete only when each is either cited against an official specification for the version used or explicitly left as a documented non-adoption with this reason.
