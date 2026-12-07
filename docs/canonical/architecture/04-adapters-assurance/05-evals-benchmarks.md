# Evals and benchmarks

Owns: measurement with variance honesty — an eval harness that reports
spread, a benchmark harness that records baselines before anyone
optimizes, and the budget checker that turns baselines into gates.

## Evals

The runner executes task sets against the scripted provider and real
runs alike, with a variance report instead of a single pass number.
Smoke sets gate everyday work; full sets gate releases. Pass-rate
claims require repetition — the standing rule is at least five runs
per task before any stability claim is written down anywhere.

## Benchmarks

The bench harness measures process memory (RSS via `/proc` on Linux,
process RSS fallback on Windows) and render behaviour. Its recorded
baseline is the input Part 2's client budgets are derived from; the
perf-budget checker then fails regressions mechanically. Rule of the
house: never tighten a budget to make a check pass — fix the client.

## Fault tie-in

Fault injection (Part 1) shares this harness family: malformed calls,
dropped streams, and killed writes are benchmark-shaped fixtures run
under eval discipline, so reliability evidence and performance
evidence live side by side.

## Proof

Harness self-checks pass standalone; five-run smoke stability is the
recorded evidence P0 asks for; budget checks exit clean on baselines.
