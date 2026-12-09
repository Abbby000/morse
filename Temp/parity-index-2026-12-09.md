# Temp parity check - 2026-12-09

Parity of `temp/` (git path `Temp/`) contents against disk and against code.
Ten read-only subagents checked one file (or one small group) each; this file
is the consolidated record. Subagent verdicts pending at first commit.

## Index parity (checked by main session, scripted)

- `temp/README.md` references: 7/7 files exist on disk.
- `temp/100x/README.md` references: 12/12 files exist on disk
  (11 local files + `Temp\00-framework-gap-report.md`).
- On-disk Markdown files under `temp/`: 20 (18 content files + 2 READMEs).
- Content files not listed in either index: 0.
- Broken references: 0.

## Case parity defect

- Git stores the folder as `Temp/` (HEAD `52e3916`, 20 files).
- The working-tree folder name is `temp` (lowercase).
- On a case-sensitive filesystem a checkout can therefore produce two
  folders, `Temp/` (tracked) and `temp/` (new). Rename in git once, to
  lowercase, when no other session has this tree open. Not done here:
  another session is concurrently editing this working tree.

## Per-file claim parity (subagents, read-only)

Headline: the gap reports (00-05b) are accurate. Of 35 claims checked across
files 00, 01, 02, 03, 04, 05a, 05b: 28 CONFIRMED, 7 PARTIAL, 0 false. Every
PARTIAL case is the same shape: core mechanism exists and is tested, but no
host wires it. The 100x set is forward design, so "target package absent" is
by design there; its 2 STALE verdicts are collisions with the slice scheme
actually in use (see `100x/04-06` below).

| File | Claims checked | CONFIRMED | PARTIAL | STALE | Correction |
| ---- | -------------- | --------- | ------- | ----- | ---------- |
| `00-framework-gap-report.md` | 5 | 4 | 1 | 0 | `capToolOutput` has a call site (`packages/core/src/tools/index.ts:160`); gap is host enablement (`outputStore` never set by a host) |
| `01-execution-core-findings.md` | 5 | 5 | 0 | 0 | None. Line numbers still exact, incl. recently changed `verify/` |
| `02-protocol-surfaces-findings.md` | 5 | 5 | 0 | 0 | None |
| `03-memory-ontology-findings.md` | 5 | 3 | 2 | 0 | Pack gate now exported (`ontology/packs/index.ts:2`, still untracked, no script gate); compaction `retain` predicate exists but agent passes none |
| `04-adapters-assurance-findings.md` | 5 | 3 | 2 | 0 | Same `capToolOutput` correction as 00 (dispatch calls it at `tools/index.ts:160` when `outputStore` set); new uncommitted `evals/injection.test.ts:146` undercuts "no prompt capture" |
| `05a-clients-tui-thin-client-findings.md` | 5 | 4 | 1 | 0 | `state/client.ts:1` transitively carries `Agent` via `InkTuiOptions`; "only clean file" overstated |
| `05b-clients-classic-cli-findings.md` | 5 | 4 | 1 | 0 | "No fake-TTY test drives classic REPL exit" overstated: `resume.test.ts:326,344` drives `repl()` + `/exit`; untested is Ctrl+C/signal exit specifically |
| `100x/00-03` | 12 | 6 | 5 | 1 | 03/A4 `capToolOutput` "no production call site" is STALE (third confirmation: dispatch at `tools/index.ts:160`); reframe A4 to "make cap+expand unconditional". Laws 1/2/4 in 00 are targets stated as laws: kernel host stub (`kernel/process.ts:11-28`), `pep?` optional and unsupplied |
| `100x/04-06` | 9 | 4 | 3 | 2 | P0 `@morse/protocol` split has not happened (protocol still in core; server is REST/SSE, no WS). 06's P/A/C spine and registry do not match the 69 WS-A..H slices in `.agents/work/slices/` |
| `100x/07-10` + manifest existence | 11 (+257 paths) | 4 | 4 | 1 | 2 | Manifest honest: 257 paths checked, 106 exist, 151 missing — every missing path is planned-new per 07's own framing. FALSE x2 in 08: Wave-0 exit criteria unmet today (A2 mandatory PEP gate; E0 every checker wired-or-parked). 09 perf section stale both ways: `bench-harness.ts:51-62` exists but ignores `--surface/--turns/--json`; selected missing metrics already fail (`check-perf-budgets.ts:196-199`) — reconciles 05b's "missing defaults to pass" to unselected metrics only |

Totals: 67 claims checked, 42 CONFIRMED, 19 PARTIAL, 4 STALE, 2 FALSE.
Manifest existence: 257 paths checked, 106 present, 151 absent (planned-new).
All ten subagents reported. The `capToolOutput`
correction was found independently by three subagents (00, 04, 100x/03-A4).

### Confirmed gaps (evidence in subagent reports)

- Kernel/socket link absent; TUI and server run the agent in-process.
- No host supplies `pep`; tool gate skipped when absent.
- `verification` computed by core, consumed by no app; runs end `end_turn` regardless.
- Session protocol is types-only (12 methods, no handler); no event sequencing or SSE replay.
- Checkpoints only in built-in tools; per-entity `journal.mutation` has no production caller.
- Async tool calling and thin subagents are spec types only; no scheduler, spawn tool, or runtime.
- TUI reducer folds `AgentEvent`, not protocol `SessionEvent`; launcher exists but is test-only.
- World-model store, budgeted projection, sanitizer done; free-text ingestion not started.
- Perf-budget checker exists but is not in `static`, CI, or lefthook; no committed metrics baseline.
- Conformance harness drives fakes only; `--surface` is never parsed by the real CLI.
- Classic REPL has no crash handler or SIGTERM/SIGHUP handling; idle Ctrl+C cannot quit.
- `opencode-hybrid` fallback logic has zero test references; connect encoders lack direct tests.
