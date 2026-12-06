# Connect: remote providers and saved connections

Owns: many-provider hosting — saved connections, encrypted credential
references, the model catalog bridge, decision tools, and the SQLite
store behind them.

## Credential hygiene

Stored keys are encrypted at rest; what flows into core is a credential
reference carrying no token material. The connection manager owns
lifecycle (add, select, refresh, remove) so hosts compose one stable
provider set from a single path instead of per-host wiring.

## Routing seam

Connect supplies model, credentials, and catalog from one place, which
is what makes routing experiments possible: the shadow-mode slice
(next files) observes picks here without touching the loop. Decision
logging (recorded choices with scope and provenance) also lives here,
feeding Part 3's ledger story from the host side.

## Store

SQLite holds connections, keys, models, decisions, and session
checkpoints behind migrations that keep older databases usable when
columns grow. Session-store semantics round-trip through the same
tests the checkpoint slice uses, prune included.

## Proof

Connect tests cover encrypted round-trips, catalog merge/selection,
decision-tool idempotency, and store migrations; the verify-connect
script exercises the whole path against a real local store.
