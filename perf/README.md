# perf baselines

Committed baseline measurements for the E2 workstream
(`Temp/100x/08-waves-and-dependencies.md`, Wave 3 slot 5).

## baselines/cli.json

Measured 2026-12-09 by `scripts/bench-harness.ts --surface cli --turns 200`
(win32). Regenerate with:

```
bun scripts/bench-harness.ts --surface cli --turns 200 --json perf/baselines/cli.json
```

The `source` field in the file is the honesty label: these numbers come from
the `evals/surface-harness` fake surface (resolved `cli`). `renderRate` is
measured dispatched turns per second (observed 3064–8590 across runs on
2026-12-09; the variance itself is evidence it is machine-noise dispatch,
not a stable render signal), not terminal renders per second.

## Gate status: PARKED, deliberately

`scripts/check-perf-budgets.ts --metrics perf/baselines/cli.json` currently
fails with `render-rate 8589.99 exceeds budget 30`. That is expected: the
budget (30) is a real-render ceiling, and no real terminal surface is being
measured yet (that is C3 conformance work).

Do not wire this checker into `scripts/check-static.ts` until a real-surface
measurement exists. Wiring it now would either fail CI permanently or force
raising the budget to fit fake-dispatch numbers. `Temp/100x/08` stop-the-line
rules forbid raising a baseline to pass.

Unpark when: C3 drives the real TUI/CLI surface through the bench harness and
`renderRate` measures renders. Then commit fresh baselines from that run, wire
`check-perf-budgets` into the static gate with `--metrics`, and delete this
parking note.
