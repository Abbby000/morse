# The agent loop

Owns: how one run progresses turn by turn — sending history to the
provider, streaming deltas back, executing tool calls, feeding results
in, and deciding when to stop.

## Shape of a turn

History grows by whole tool rounds; a round is never split. The loop
asks the model provider for one turn, folds streamed text and tool
calls, dispatches calls through the policy gate (see the policy file in
this folder), appends results, and repeats until the model ends its
turn with no calls, a limit trips, or the user aborts.

## Rules that matter

- One run at a time per agent instance; concurrent starts are rejected.
- Transient provider failures (network, 429, 5xx) retry with abort-aware
  backoff; a 401 invalidates credentials and retries once after reload.
- Repeated identical calls are a stall signal, not progress.
- Completion claims pass through the evidence ledger before they are
  trusted; model text alone never counts as proof of done.
- Structured plans, when supplied, are validated before the first tool
  call runs, so a malformed plan costs no side effects.

## Slice work here

Ratify completion gating in the loop; add per-turn/token/cost budgets;
propagate cancellation through provider calls and tool calls; keep the
scripted provider deterministic so loop tests catch extra model calls.

## Proof

Loop tests with the scripted provider cover stop reasons, retry paths,
stall detection, abort during stream and during tool execution, and
budget trips — each limit must be seen to trip, not assumed.
