# perf baselines

Committed baseline measurements for the E2 workstream
(`Temp/100x/08-waves-and-dependencies.md`, Wave 3 slot 5).

## baselines/cli.json

Fresh measured run recorded 2026-12-09. Host DESKTOP-ESIL03S.
Platform win32 on Windows NT 10.0.18363.0.
CPU Intel Celeron N4120 @ 1.10GHz. RAM 4108341248 bytes total detected.
Bun 1.4.4.

Command line per repetition.

```
bun scripts/bench-harness.ts --surface cli --turns 200 --json <run-file>
```

Repetitions 5. All 5 runs exited 0 with 200 ok turns and 400 events received.
The committed file is run 1 copied verbatim. Run 1 was the median run by
`renderRate` and also the median run by `totalMs`.

| Run | recordedAt               | renderRate         | totalMs  | firstFrameMs | clientIdleBytes | clientPeakBytes |
| --- | ------------------------ | ------------------ | -------- | ------------ | --------------- | --------------- |
| 1   | 2026-12-09T12:33:35.551Z | 8043.143421311917  | 24.8659  | 7.7766       | 18632704        | 19927040        |
| 2   | 2026-12-09T12:33:35.724Z | 10786.78834163916  | 18.5412  | 1.5314       | 19210240        | 22106112        |
| 3   | 2026-12-09T12:33:36.089Z | 1650.2644136156716 | 121.1927 | 1.6551       | 18214912        | 19808256        |
| 4   | 2026-12-09T12:33:36.340Z | 20159.664543182    | 9.9208   | 1.9973       | 19156992        | 19894272        |
| 5   | 2026-12-09T12:33:36.602Z | 1952.232768617468  | 102.4468 | 2.7736       | 19222528        | 20336640        |

Median values across the 5 runs. `renderRate` median 8043.143421311917.
`renderRate` range 1650.2644136156716 to 20159.664543182. `totalMs` range
9.9208 to 121.1927. `firstFrameMs` range 1.5314 to 7.7766.

A single-run regeneration writes a fresh single run and will differ from the
median-of-5 file above.

```
bun scripts/bench-harness.ts --surface cli --turns 200 --json perf/baselines/cli.json
```

The `source` field in the file is the honesty label. These numbers come from
the `evals/surface-harness` fake surface (resolved `cli`). `renderRate` is
measured dispatched turns per second, not terminal renders per second.
`firstFrameMs` is measured first-turn time for handshake plus dispatch plus
events, not a paint time. RSS fields are current-process RSS samples on win32.
`kernelGrowthBytes` is `clientPeakBytes` minus `clientIdleBytes` from the same
process. It is not a separate kernel process measurement.

The 12x spread in `renderRate` over identical 200-turn runs is the limiter
evidence. The timed work is in-process fake dispatch with no terminal paint
and no external IO wait. Scheduling noise therefore dominates the rate.

## Metrics still unmeasured

| Metric                      | Status     | Reason                                                                                                          |
| --------------------------- | ---------- | --------------------------------------------------------------------------------------------------------------- |
| Real terminal render rate   | Unmeasured | The harness drives the fake surface only. No real terminal is driven yet. That is C3 conformance work.          |
| Real first-frame paint time | Unmeasured | `firstFrameMs` measures handshake plus first dispatch plus events. No paint is measured.                        |
| Separate kernel growth      | Unmeasured | `kernelGrowthBytes` is a same-process RSS delta computed by the harness. No separate kernel process is sampled. |
| Web and desktop surfaces    | Unmeasured | The harness help states web and desktop are not implemented yet.                                                |

All three budget-checked fields are measured and non-zero in the committed
file. They are `clientIdleBytes` 18632704, `clientPeakBytes` 19927040, and
`renderRate` 8043.143421311917.

## Gate status: PARKED, deliberately

Checker command against the committed baseline.

```
bun scripts/check-perf-budgets.ts --metrics perf/baselines/cli.json
```

Measured verdict on 2026-12-09. Overall exit code 1.

| Metric          | Value             | Budget    | Verdict                                                                        |
| --------------- | ----------------- | --------- | ------------------------------------------------------------------------------ |
| client-idle-rss | 18632704          | 73400320  | Pass when run alone with exit 0                                                |
| client-peak-rss | 19927040          | 115343360 | Pass when run alone with exit 0                                                |
| render-rate     | 8043.143421311917 | 30        | Fail with exit 1 and message `render-rate 8043.143421311917 exceeds budget 30` |

That failure is expected. The budget of 30 is a real-render ceiling. No real
terminal surface is being measured yet. Budgets were not tuned to force green.

Do not wire this checker into `scripts/check-static.ts` until a real-surface
measurement exists. Wiring it now would either fail CI permanently or force
raising the budget to fit fake-dispatch numbers. `Temp/100x/08` stop-the-line
rules forbid raising a baseline to pass.

Unpark when C3 drives the real TUI or CLI surface through the bench harness
and `renderRate` measures renders. Then commit fresh baselines from that run,
wire `check-perf-budgets` into the static gate with `--metrics`, and delete
this parking note.
