# Local adapters

Owns: the host machine itself — filesystem with atomic writes, the
shell runner, platform detection, and the file session store.

## Filesystem

Atomic write (temp plus rename) preserving mode, counterpoint to the
checkpoint rules in Part 1. Containment for tool paths is enforced in
core runtime: tools resolve inside the workspace there, after symlink
resolution. The adapter filesystem exposes `realpath` but does not
itself refuse writes that escape. Session checkpoints persist as files
the server can list, restore, prune, and delete together with their
session.

## Shell runner

Spawn with timeout, output cap, and process-group kill: Windows kills
the tree via `taskkill /t /f`, other platforms escalate SIGTERM then
SIGKILL. Abort from the loop reaches here through the runner port.
Shell detection is Windows-first (Git Bash candidates); non-Windows
resolving to git-bash is a known partial to close when a POSIX host
lands.

## Platform honesty

Base instructions still state nothing is sandboxed by default. Sandbox
policy types exist in core, but a jail exists only where an adapter
enforces it — docs must name the enforcing adapter rather than imply
protection from types alone.

## Proof

Adapter tests cover atomicity under kill, runner timeout/cap/kill,
and checkpoint round-trips. Session delete removing files with data
is covered by server tests, not adapter tests.
