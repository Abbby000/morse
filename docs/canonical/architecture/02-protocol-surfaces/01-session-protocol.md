# Session protocol

Owns: the contract every surface speaks to the kernel — twelve commands
and their events, framed as JSON-RPC 2.0 over newline-delimited JSON,
versioned by the application handshake rather than the envelope.

## Shape

Requests carry `jsonrpc`, `id`, and `method`; responses and events are
typed unions the client can switch over exhaustively. Method names in
the `rpc.` space are reserved. The protocol version (currently 1.0.0)
travels in the handshake result, so a peer negotiation failure is a
structured rejection, not a garbled stream.

## Why types only, first

The protocol landed as types plus guards before any transport or caller
migration. That sequencing let golden transcripts pin the command names
and a fake surface prove conformance before the real TUI moved. Renaming
a method or an event field later breaks those transcripts on purpose —
the fixture is the change detector for accidental contract drift.

## Slice work here

Session interface; execution interface (next file); boundary schema
validation; version handshake; golden transcripts; fake surface
harness. Each landed as its own commit with tests before any surface
ported.

## Proof

Protocol tests pin method/event enums and guards; golden-transcript
tests compare the recorded fixture; surface conformance drives a fake
client that speaks only the public protocol.
