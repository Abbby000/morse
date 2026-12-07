# Checkpoints and rollback

Owns: making every mutation reversible. Before a write lands, the
current state is checkpointed; if the write fails or the run is judged
wrong, one command restores the prior state.

## Invariants

- Checkpoint precedes mutation, always — including adapter and plugin
  tools, which pass the same gate as built-ins.
- Writes are atomic: temp file plus rename, preserving mode, line
  endings, and encoding, so a killed write never leaves a torn file.
- Mutations touching one entity are serialized, so two runs cannot
  interleave half-states on the same file.
- Rollback is a tested path, not a promise: corrupt or fail a write on
  purpose and prove the restore brings back byte-identical content.

## Slice work here

Prove checkpoint-before-mutation plus rollback after a failed write;
prove atomic-write invariants (permissions and CRLF survive); add
per-entity mutation serialization. Hosts persist checkpoints through
the session store port; the server exposes list/restore/prune over its
checkpoint endpoints, and deleting a session removes its checkpoints.

## Proof

Checkpoint tests fail the write mid-flight and assert restoration;
atomicity tests assert mode and line endings after rewrite; the
invariant suite re-checks rollback as part of Part 1's exit gate.
