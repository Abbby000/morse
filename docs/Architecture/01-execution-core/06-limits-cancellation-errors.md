# Limits, cancellation, and errors

Owns: the three ways a run is bounded — how much it may spend, how it
stops when asked, and how failures are described to each audience.

## Limits

Every turn is bounded by turn count, token budget, cost budget, and a
repeated-failure ceiling. Each limit must be seen to trip in a test
with a tiny budget; a limit nobody has watched trip is decoration.
Shell work is separately bounded by timeout, output cap, and
process-group kill in the runner adapter.

## Cancellation

Abort is checked after provider calls and after tool dispatch, and the
signal threads into in-flight work: a provider stream stops, a running
command's whole tree is killed. Terminal and child processes are
restored on every exit path — that promise is audited in Part 2.

## Errors

Failures carry a kind (auth, network, provider, cancelled) and two
messages: one the model can act on (what to do differently) and one
the user can understand (what happened). Tool failures are data
returned to the model, distinct from run-ending errors. The other
agent's typed-error slice landed this shape; callers should consume
the kind, never string-match messages.

## Proof

Budget tests trip each ceiling; cancellation tests abort mid-stream and
mid-command; error tests assert both messages and the kind for every
failure class.
