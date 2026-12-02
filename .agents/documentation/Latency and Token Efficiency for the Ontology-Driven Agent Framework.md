# Latency and Token Efficiency for the Ontology-Driven Agent Framework

How to keep token cost minimal and responses fast, so users never feel the framework's complexity.

## The short answer

Keep the ontology out of the model's path wherever you can, and spend your effort on round trips and repeated tokens. Most cost and delay in an agent comes from there, not from the framework's own logic.

## Where the time and tokens actually go

- **Latency** is roughly the number of model round trips, times the time to first token plus generation time, plus tool execution time, plus your own framework overhead. Overhead is the only part you fully control, and the round trips are the biggest lever.
- **Tokens** are mostly input that gets re-sent every turn: system prompt, tool catalog, history, and tool outputs. Output tokens cost more per token but are far fewer.

So the ontology has to be **compiled into small derived text**, never shipped as schema. Validation, entity resolution and constraint checks are plain local code, run in microseconds, and cost zero model tokens.

## Token levers (highest return first)

1. **Prompt caching.** Order every request as stable first, volatile last: system header, trust conventions, capability catalog, project instructions, then plan, projection, recent turns. Never put changing content early, because one changed byte invalidates the cached prefix. Make the projection append-only within a task where you can. Check your provider's cache TTL and pricing.
2. **Cap and handle tool output.** Never return a raw 5,000-line output. Return head and tail, plus an ID the model can use to fetch a range or grep it. Read symbols or line ranges (via your LSP or index) instead of whole files, and write edits as small diffs.
3. **A small, lazy capability catalog.** The Capability Router shows only the capabilities that are relevant now and whose preconditions are satisfied, with one-line descriptions. Full schemas load only when a capability is chosen.
4. **Deterministic compaction.** Because the ledger and world model are structured, you can compact by rule: keep the goal, plan, touched entities, open claims and decisions, and replace raw output with references. That costs no model call. Use an LLM summary only as a fallback, on a cheap model.
5. **Actionable, terse errors.** A vague error causes retry loops, and those are the most expensive tokens you will ever spend.
6. **Model routing.** Use a small, fast model for classification, routing, summaries and trivial edits, and a strong model for planning and hard edits, escalating on failure. This is the riskiest lever, so gate it behind evals.

## Latency levers

1. **Cut round trips first.** Run independent reads in parallel. Fold verification into the action: after an edit, the runtime itself runs the formatter and a syntax or typecheck and returns the result in the same tool result, saving a whole turn.
2. **Stream everything.** Render tokens as they arrive, and start executing a tool call as soon as its arguments finish streaming, not when the whole response ends.
3. **Overlap work.** While a tool runs, build the next projection. After a read, prefetch symbols. After an edit, start the typecheck in the background. While the user is reading an approval prompt, keep read-only work going.
4. **Keep the server warm.** The client/server split helps here. A persistent server keeps indexes, the world model and compiled packs in memory, so the TUI connects instantly. Compile domain packs to a cached binary or JSON artifact at build time instead of parsing YAML at startup.
5. **Incremental everything.** Use file watchers with hash shortcuts (mtime and size first, then hash), incremental typecheck, and cached test results keyed by file hashes. The claim freshness rules in the architecture document give you that invalidation logic for free.

## Making the complexity invisible

- **Tiered pipeline, proportional ceremony.** Classify each request into a fast path, a standard path, or a deep path. "What does this function do?" should skip planning, plan validation and verification entirely. Only mutating, multi-step work pays for the full loop. Read-only, low-risk actions should never prompt for approval.
- **Perceived latency matters more than total latency.** Acknowledge input immediately, show an activity indicator, and stream the plan as it forms. Time to the first visible output should be dominated by the model, not by your code.
- **Progressive disclosure.** Users see the result and, when it matters, an approval with a diff preview. Ontology concepts never appear in normal use, and errors are always translated into plain language.
- **Zero configuration by default.** Packs, policies and modes should have sensible defaults. If using it requires understanding the ontology, the complexity is showing.

## Budgets that make this enforceable

| Budget | Suggested starting target | How to check |
| --- | --- | --- |
| Framework overhead per turn (excluding model and tool time) | p95 under \~50 ms | Scripted-provider perf test in CI |
| Time to first visible output | Under \~300 ms from keypress, on top of model time | TUI timing trace |
| Server cold start / client connect | Client connects to a warm server near-instantly | Startup benchmark |
| Extra tokens vs. ontology-off baseline, per turn | Capped (pick a number, for example 10%) | Ledger token attribution |
| **Net cost per solved task** | Lower than baseline | A/B evals |

These are starting points to tune, not guarantees. The last row is the one that matters: the ontology may add tokens per turn, but it should reduce turns, retries and false starts, so judge it per solved task, never per turn.

## Order of implementation

1. **Instrument first.** Attribute tokens and milliseconds to each component (header, catalog, projection, history, tool output, framework overhead) in the ledger. Without this you will optimize the wrong thing.
2. Prompt-cache-friendly request layout.
3. Tool output caps with handles.
4. Fast-path classification.
5. Parallel and streaming tool execution, plus verify-in-the-same-turn.
6. Warm server and compiled packs.
7. Model routing.
8. Speculative prefetch.

## Failure modes to watch for

- Cache-busting by dynamic content early in the prompt.
- Over-aggressive compaction that quietly drops the task.
- Speculative work that burns CPU for nothing.
- Latency regressions that go unnoticed. The scripted provider makes overhead tests deterministic, so latency regressions can fail CI.

## Next step

Add this as a "Performance architecture" section in `docs/ARCHITECTURE.md`, and give your coding agent a ledger instrumentation task so you get the token and latency breakdown first.
