# Runtime confinement

Owns: the one module in core through which filesystem and process access
flows, so sandbox policy is applied before work starts rather than
checked after the fact in each tool.

## Why one boundary

If every tool resolves paths and spawns processes its own way, policy
checks drift apart. Routing core OS access through runtime wrappers
means `resolveInside`, policy evaluation, and process-group handling
live in exactly one place, and new core files never import raw node
filesystem or child-process APIs outside known exceptions.

## What lives here

- Path resolution with workspace containment after symlink resolution.
- Sandbox policy checks (path, command, network, limits) applied at the
  boundary, before the underlying operation runs.
- Process spawning through the host-provided runner port, with timeouts
  and whole-tree kills owned by the adapter layer (Part 4).

## Slice work here

Build the runtime module; migrate the core tool filesystem callers onto
it; add traversal and symlink escape tests that must fail closed. The
migration matters more than the module: a second, older path-resolution
route defeats the boundary.

## Proof

Escape attempts — `..` segments, absolute paths outside the root,
symlinks pointing out — are rejected in tests; boundary checks confirm
core still imports no app or adapter code.
