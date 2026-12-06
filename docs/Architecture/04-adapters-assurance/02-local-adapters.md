# Local adapters

Owns: the host machine itself — filesystem with atomic writes, the
shell runner, platform detection, and the file session store.

## Filesystem

Atomic write (temp plus rename) preserving mode, counterpoint to the
checkpoint rules in Part 1. Containment is enforced twice by design:
tools resolve inside the workspace through core runtime, and the
adapter refuses writes that escape after symlink resolution. Session
checkpoints persist as files the server can list, restore, prune, and
delete together with their session.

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
checkpoint round-trips, and session delete removing files with data.
