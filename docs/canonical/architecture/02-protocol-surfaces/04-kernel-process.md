# Kernel process

Owns: the long-lived process that hosts sessions independently of any
client window. The kernel is a small state machine for run state —
phases like running and awaiting-tool — with IO kept outside it; the
agent loop does work, the kernel validates transitions and emits
events hosts can observe.

## Why a process, not a library call

A library call dies with its window. A kernel process survives client
disconnects, so a session keeps running (or stays resumable) while the
TUI is closed, a terminal is resized, or a second client attaches.
The launcher starts or attaches to this process; it never embeds the
loop in the client.

## Composition rules

Hosts compose core with adapters; the kernel imports no app or adapter
code. A phase change alters host assumptions, so hosts and their tests
update in the same change. The busy guard reads kernel phase instead
of duplicating run-state bookkeeping in each surface.

## Slice work here

Run the kernel as a long-lived process hosting sessions; pin session
survival across client disconnect in tests; keep hot-reload behaviour
(snapshot carries history between agent instances) working under the
process model.

## Proof

Process tests start a kernel, run a session, drop the client, and
assert the session is still there to reattach and continue.
