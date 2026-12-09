# 09 - Assurance: SLOs, budgets, evals, conformance, security

The rule from the gap report: a claim without a gate is a wish. This file turns the 100x
targets into measurable checks.

## 1. Service-level objectives

| Area     | SLO                                         | How measured                      |
| -------- | ------------------------------------------- | --------------------------------- |
| Protocol | Zero sequence gaps in normal operation      | conformance host suite            |
| Protocol | Resume from any seq, <= 1 duplicate, 0 loss | replay test with a dropped client |
| Protocol | 1M-event session resume < 100 ms            | indexed journal benchmark         |
| Kernel   | 100 concurrent sessions, no cross-talk      | stress fixture                    |
| Kernel   | 200-turn growth < 32 MB                     | RSS sample per 10 turns           |
| Kernel   | Crash recovery loses no committed event     | kill -9 fixture, replay hash      |
| Client   | First frame < 16 ms                         | driven-frame harness              |
| Client   | 60 fps while streaming                      | render-rate harness               |
| Client   | Flat memory over 1M replayed events         | windowed replay test              |
| Server   | p99 command latency < 50 ms                 | load fixture                      |
| Server   | 500 active sessions per node                | soak fixture                      |
| Security | Zero secret canaries in events/logs         | canary over real artifacts        |

Numbers are provisional until a baseline exists. Once a baseline is committed, a
regression beyond 10% fails CI.

## 2. Performance budgets

Current state: `scripts/check-perf-budgets.ts` requires a metrics JSON that does not
exist, is not gated, and checks render rate as a ceiling (`:42-46`) while the doc treats
~30/s as a target. Fix all three.

Harness contract:

```bash
bun scripts/bench-harness.ts --surface tui --turns 200 --json perf/baselines/tui.json
bun scripts/check-perf-budgets.ts --metrics perf/baselines/tui.json
```

Metrics per surface:

| Metric                | Meaning                                 | Direction                             |
| --------------------- | --------------------------------------- | ------------------------------------- |
| `firstFrameMs`        | time from launch to first painted frame | lower                                 |
| `renderRate`          | frames per second while streaming       | higher is better (fix the comparison) |
| `idleRssMb`           | RSS with no run                         | lower                                 |
| `peakRssMb`           | RSS during a 200-turn run               | lower                                 |
| `growthBytes200Turns` | heap growth over 200 turns              | lower                                 |
| `replayMs1M`          | time to replay 1M events                | lower                                 |
| `connectMs`           | time to attach after first frame        | lower                                 |

A missing metric fails. It does not default to zero and pass (`:189-208` today).

## 3. Eval matrix

Current state: the runner has no repeats, and `allTasks === smokeTasks` (4 tasks).

Target:

| Axis           | Values                                                                                                 |
| -------------- | ------------------------------------------------------------------------------------------------------ |
| Task families  | read, edit, multi-file refactor, error recovery, approval, compaction, memory recall, subagent, replay |
| Repeats        | 5 per task                                                                                             |
| Report         | mean, stddev, min/max, pass rate, token and latency attribution                                        |
| Providers      | scripted (deterministic) + one live provider behind a flag                                             |
| Fault variants | each fault in the matrix run against the smoke set                                                     |

```bash
bun evals/runner.ts --set full --repeat 5 --report evals/reports/latest.json
```

A task counts as stable only if all 5 repeats agree. Flaky tasks are quarantined with an
issue, never deleted.

## 4. Fault-injection matrix

| Fault              | Invariant it must not violate                  |
| ------------------ | ---------------------------------------------- |
| Provider stall     | abort/limit fires, no hung turn                |
| Partial SSE        | no half-tool-call executed                     |
| Tool crash         | turn fails typed, session survives             |
| Disk full          | journal append fails loudly, no partial commit |
| Socket drop        | client resumes with no gap                     |
| Replay gap         | client requests replay, never guesses          |
| Clock jump         | timeouts use a monotonic clock                 |
| OOM / large output | cap or spill, no kernel death                  |

Evidence: committed JSON runs under `evals/fixtures/fault-runs/`, five repeats each.

## 5. Conformance matrix

One suite, many surfaces. A surface declares capabilities; the suite runs the declared
ones and fails on a silent skip.

| Capability         | cli | tui | web | desktop | embed | mobile  | ide |
| ------------------ | --- | --- | --- | ------- | ----- | ------- | --- |
| handshake          | yes | yes | yes | yes     | yes   | yes     | yes |
| create/resume      | yes | yes | yes | yes     | yes   | yes     | yes |
| event replay       | yes | yes | yes | yes     | yes   | partial | yes |
| approvals          | yes | yes | yes | yes     | host  | notif   | yes |
| steer              | no  | yes | yes | yes     | host  | yes     | yes |
| interrupt          | yes | yes | yes | yes     | yes   | yes     | yes |
| links view         | no  | yes | yes | yes     | host  | no      | yes |
| checkpoint restore | no  | yes | yes | yes     | host  | no      | yes |

```bash
bun test conformance --surface tui
```

The real CLI and TUI must be adapters. The fake surface is a test double, not the only
subject.

## 6. Security gates

| Gate                 | Check                                                                  |
| -------------------- | ---------------------------------------------------------------------- |
| Token leakage        | no bearer tokens in events, logs, or error payloads                    |
| Origin confusion     | browser transport rejects a mismatched origin                          |
| Expired token replay | server rejects after expiry and revocation                             |
| Sandbox escape       | path traversal and symlink cases from the invariants suite             |
| Secret canary        | canaries planted in real artifacts and scanned, not in-process samples |
| Prompt injection     | the injection corpus, including the 3 currently blocked cases          |
| Capability ceiling   | a session cannot call a tool outside its grant                         |

## 7. CI wiring

Required checks (all in `scripts/check-static.ts` or CI):

```
types lint hygiene boundaries modules cycles deadcode secrets
api integrity licenses manifest decisions size diff-size
test-accompaniment dup docs burndown fmt audit
pack-evals report secret-canary perf-budgets replay
conformance(host) conformance(cli) conformance(tui)
fault-matrix
```

The gap report found `pack-evals`, `report`, `secret-canary`, `perf-budgets`, `replay`,
`verify-connect`, `verify-opencode`, `interface`, `pty-exit`, and `upgrade-score`
unwired. Each is either wired or explicitly parked with a decision record.

## 8. Evidence policy

- Every "done" claim links a committed artifact: a test name, a baseline JSON, a replay
  fixture, or a report.
- Baselines live in `perf/baselines/` and are regenerated by one documented command.
- Experiments (ontology A/B, routing shadow) live in
  `docs/canonical/experiments/` with pre-registered kill criteria.
- Local logs under `.agents/work/` are not evidence. They are scratch.
- A gate that skips on this platform says so in its output and in CI.

## 9. Reviewer checklist

For each workstream:

- Does the acceptance command actually exercise the feature, or a proxy?
- Is there a test that fails before and passes after?
- Is any test weakened, skipped, or made conditional?
- Are sequence, abort, retry, and error paths covered?
- Is the client free of agent imports?
- Is the policy gate present on the path?
- Is any output uncapped?
- Is any claim unledgered?
- Does the doc match the code after the change?
