# Client rendering and state

Owns: how any client turns the event stream into a screen — one set of
folding rules, three presentations (terminal, browser, desktop shell),
so behaviour cannot drift between kinds.

## Event folding

Clients consume ordered events (run phases, tool calls, approvals,
usage, steers, completions) through a single pure reducer per kind.
The reducer is the only place view state changes; rendering reads it.
Kernel phase (Part 2) drives busy/awaiting presentation — clients never
infer run state from their own timers or socket health.

## Shared presentation rules

- Transcripts are bounded windows over an unbounded stream: newest
  kept, older evicted by the same retention thinking as compaction
  (Part 3), never by accident.
- Tool calls render as quiet one-line summaries with expand-on-demand;
  full output follows the output-cap contract (Part 4), identical in
  terminal and browser.
- Approvals are first-class views keyed by request id, identical in
  content across kinds: command, pattern scope, expiry on allow-always.
- Usage/cost surfaces read attribution fields (Part 3) when present and
  degrade to turn counts when not — never invent numbers.

## Async and steer rendering

Progress events from async calls (Part 1 design) render as live rows
with cancel affordances; queued calls show queue position; a steer
renders as a visible marker in the transcript with its ledger entry
linked, so the user can see where they redirected the run.

## Theme and accessibility

Tokens come from the shared UI package; light/dark selection behaves
identically per kind. Terminal kinds honour `NO_COLOR` and width
truncation; browser/desktop kinds expose the same states to assistive
technologies as text, not colour-only signals.

## Proof obligations

Reducer tests per kind over the same fixture streams; driven-frame
checks for CLI, DOM checks for web/desktop shells; transcript-bound
tests under long-session replay.
