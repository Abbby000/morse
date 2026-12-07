# Provider adapters

Owns: everything between the provider-neutral core ports and one real
model service — here the Codex adapter: token source, model catalog,
request encoding, and SSE folding.

## Boundaries

Core sees `ModelProvider` and `ModelCatalog` ports only. The adapter
owns wire format (Responses encoding, `store: false`, prompt cache
keys), stream parsing (pure frame parser, fold into turns), and the
stream watchdog. A host without credentials gets a clean unavailable
result at composition time, never an import-time explosion.

## Auth discipline

Single-flight refresh, compare-and-swap write-back only when the token
actually rotated, JWT expiry parsing. The 401 recovery in the loop
invalidates and re-reads through this same source — one more reason
the adapter must expose invalidation, not hide it.

## Slice work here

Catalog fetching with review-model filtering lives adapter-side;
selection and context-budget logic were deliberately moved into core
as provider-neutral functions. New providers are new adapters behind
the same ports — the connect package (next-but-one file) is the
pattern for many-provider hosts.

## Proof

Adapter tests cover frame parsing, token rotation races, catalog
filtering, and watchdog timeouts; core loop tests run unchanged
against the scripted provider (Part 1).
