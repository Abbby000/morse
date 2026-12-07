# Schema validation and handshake

Owns: the boundary where untrusted bytes become trusted types, and the
negotiation that decides whether two peers may speak at all.

## Boundary validation

Envelope and event payloads validate against JSON Schema at the edge,
with JSON-RPC error codes (-32700…-32000 keep their standard meanings;
application errors live outside that range). Inside the boundary,
internal code trusts the types — validation is concentrated at ingress
so the kernel never re-checks its own framed shapes.

## Handshake rules

Version comparison follows SemVer: same-major compatibility, structured
rejection otherwise, carrying the peer's version and the required
range. Surface profiles (what a given client can render or is capable of)
validate at runtime during negotiation, so a thin client never receives
event shapes it cannot paint. The profile check runs on every connect,
not just the first.

## Slice work here

Boundary validator with standard error mapping; handshake with
same-major rule and profile validation; a recorded decision on whether
external standards (MCP, LSP) are adopted as adapter inputs later or
rejected deliberately — the research draft recommends later-adapter,
never base framing, because neither offers a compatible handshake for
this envelope.

## Proof

Validator tests reject malformed envelopes with the right codes;
handshake tests cover accept, same-major upgrade, cross-major
rejection, and invalid profiles.
