import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import {
  aSlices,
  bSlices,
  cSlices,
  dSlices,
  eSlices,
} from "./generate-plan-slices.ts";

const root = process.cwd();
const out = join(root, ".agents", "work");
const slicesDir = join(out, "slices");
mkdirSync(slicesDir, { recursive: true });

type Req = {
  id: string;
  source: string;
  text: string;
  type: string;
  ws: string;
  verify: string;
  status: string;
};

const req: Req[] = [];
const addReq = (
  id: string,
  source: string,
  text: string,
  type: string,
  ws: string,
  verify: string,
  status = "pending",
) => req.push({ id, source, text, type, ws, verify, status });

const A = "ARCHITECTURE.md";
const H = "agent-hardening-plan.md";
const R =
  "Risk Register and Mitigations for the Ontology-Driven Agent Framework.md";
const S = "Interaction Surfaces One Foundation, Many Tranches.md";
const L =
  "Latency and Token Efficiency for the Ontology-Driven Agent Framework.md";
const B = "strength-bar item";
const D = "design target";

addReq(
  "REQ-001",
  `${A}:517 (invariant 1)`,
  "The system shall reject every write whose resolved path, after symlink following, is outside the workspace root.",
  "invariant",
  "WS-A",
  "bun test packages/core/src/sandbox/paths.test.ts (traversal and symlink cases)",
  "pending (partial: packages/core/src/sandbox/policy.ts:9-57)",
);
addReq(
  "REQ-002",
  `${A}:518 (invariant 2)`,
  "The system shall require a fresh ReadReceipt for a file before editing it and reject a stale receipt.",
  "invariant",
  "WS-C",
  "bun test packages/core/src/ontology/world-model.test.ts (stale receipt case)",
  "pending (partial: world-model.ts:80-97)",
);
addReq(
  "REQ-003",
  `${A}:519 (invariant 3)`,
  "The system shall treat zero or multiple matches for an anchored edit as an error.",
  "invariant",
  "WS-A",
  "bun test packages/core/src/internal/tools/edit.test.ts (zero and multiple match cases)",
);
addReq(
  "REQ-004",
  `${A}:520 (invariant 4)`,
  "The system shall checkpoint before every mutation and expose a one-command rollback.",
  "invariant",
  "WS-A",
  "bun test packages/core/src/internal/checkpoint.test.ts (restore after failed write)",
  "pending (partial: packages/core/src/ports/session.ts:3-26, agent.ts:120-156)",
);
addReq(
  "REQ-005",
  `${A}:521 (invariant 5)`,
  "The system shall write atomically and preserve permissions, line endings and encoding.",
  "invariant",
  "WS-A",
  "bun test packages/adapters/local/src/fs.test.ts (permissions and CRLF preservation)",
  "pending (partial: packages/adapters/local/src/fs.ts:19-29)",
);
addReq(
  "REQ-006",
  `${A}:522 (invariant 6)`,
  "The system shall bound every turn by turns, tokens, cost and repeated failures.",
  "invariant",
  "WS-A",
  "bun test packages/core/src/internal/agent.test.ts (each limit trips)",
  "pending (partial: agent.ts:69-71,394-411)",
);
addReq(
  "REQ-007",
  `${A}:523 (invariant 7)`,
  "The system shall apply timeouts, output caps and process-group kill to shell commands and require approval for destructive patterns.",
  "invariant",
  "WS-A",
  "bun test packages/core/src/internal/approval.test.ts and packages/adapters/local/src/runner.test.ts",
);
addReq(
  "REQ-008",
  `${A}:524 (invariant 8)`,
  "The system shall prevent secrets from reaching the model or logs.",
  "invariant",
  "WS-E",
  "bun test packages/connect/src/crypto.test.ts with a canary secret (no occurrence in captured output)",
);
addReq(
  "REQ-009",
  `${A}:525 (invariant 9)`,
  "The system shall stop in-flight work on cancellation.",
  "invariant",
  "WS-A",
  "bun test packages/core/src/internal/agent.test.ts (abort during provider and tool call)",
  "pending (partial: apps/cli/src/tui/shell/shell-view.tsx:35-96)",
);
addReq(
  "REQ-010",
  `${A}:526 (invariant 10)`,
  "The system shall restore the terminal and terminate child processes on every exit path.",
  "invariant",
  "WS-B",
  "PTY script .agents/work/probes/pty-exit.ts over SIGTERM, SIGHUP and Ctrl+D",
  "pending (partial: apps/cli/src/tui/shell/signals.ts)",
);
addReq(
  "REQ-011",
  `${A}:527 (invariant 11)`,
  "The system shall gate completion claims on evidence.",
  "invariant",
  "WS-C",
  "bun test packages/core/src/verify/verify.test.ts and packages/core/src/internal/agent.test.ts",
  "satisfied-by-existing (packages/core/src/verify/verify.ts:8-71, agent.ts:292-310,413-441)",
);
addReq(
  "REQ-012",
  `${A}:528 (invariant 12)`,
  "The system shall fail the gate when a test is deleted or weakened.",
  "invariant",
  "WS-H",
  "bun scripts/check-test-integrity.ts against the base-ref test manifest",
);
addReq(
  "REQ-013",
  `${A}:529 (invariant 13)`,
  "The system shall route adapters and plugins through the same policy gate as built-ins.",
  "invariant",
  "WS-C",
  "bun test packages/core/src/internal/tools/rogue-adapter.test.ts (rogue adapter denied)",
);

addReq(
  "REQ-014",
  `${R}:54-56,257 (R1 wave 1)`,
  "The system shall keep the ontology thin and record a quarterly prune check.",
  "risk",
  "WS-C",
  "bun scripts/check-pack-size.ts with documented thresholds",
);
addReq(
  "REQ-015",
  `${R}:63-65,257 (R2 wave 1)`,
  "The system shall support ontology-off comparison with at least five runs per task and recorded kill criteria.",
  "risk",
  "WS-D",
  "bun evals/runner.ts --compare --runs 5",
);
addReq(
  "REQ-016",
  `${R}:72-74,257 (R3 wave 1)`,
  "The system shall confine filesystem and process access to one runtime module and ban direct access elsewhere.",
  "risk",
  "WS-A",
  "bun scripts/check-runtime-confinement.ts and bun run boundaries",
);
addReq(
  "REQ-017",
  `${R}:22,257 (R4 wave 1)`,
  "The system shall block or require approval for destructive and out-of-scope actions.",
  "risk",
  "WS-A",
  "bun test apps/cli/src/approve.test.ts",
);
addReq(
  "REQ-018",
  `${R}:23,90-92,257 (R5 wave 1)`,
  "The system shall label trust and apply an injection corpus and a network egress allowlist.",
  "risk",
  "WS-E",
  "bun test evals/injection.test.ts with canary secrets",
);
addReq(
  "REQ-019",
  `${R}:24,259 (R6 wave 2)`,
  "The system shall classify untrusted tools, packs and plugins and deny by default until annotated.",
  "risk",
  "WS-C",
  "bun test packages/core/src/internal/tools/lifting-tiers.test.ts",
);
addReq(
  "REQ-020",
  `${R}:25,257 (R7 wave 1)`,
  "The system shall handle secrets so they never enter the ledger or model context.",
  "risk",
  "WS-E",
  "canary test in bun test packages/connect/src/crypto.test.ts",
);
addReq(
  "REQ-021",
  `${R}:26,259 (R8 wave 2)`,
  "The system shall enforce sandbox escape tests and an autonomy ceiling.",
  "risk",
  "WS-A",
  "bun test packages/core/src/sandbox/escape.test.ts",
);
addReq(
  "REQ-022",
  `${R}:27,259 (R9 wave 2)`,
  "The system shall authenticate remote surfaces before any session command is accepted.",
  "risk",
  "WS-B",
  "bun test apps/server/src/auth.test.ts (unauthenticated request rejected)",
);
addReq(
  "REQ-023",
  `${R}:28,127-129,257 (R10 wave 1)`,
  "The system shall keep an unverified section in reports and detect false completion.",
  "risk",
  "WS-C",
  "bun evals/runner.ts --smoke --false-completion",
);
addReq(
  "REQ-024",
  `${R}:29,134-136,259 (R11 wave 2)`,
  "The system shall keep the world model authoritative from the filesystem and report drift.",
  "risk",
  "WS-C",
  "bun test packages/core/src/ontology/world-model.test.ts (hash drift case)",
);
addReq(
  "REQ-025",
  `${R}:30,261 (R12 wave 3)`,
  "The system shall reject valid behavior only with a documented reason and a schema-tolerance test.",
  "risk",
  "WS-C",
  "bun test packages/core/src/internal/tools/schema-tolerance.test.ts",
);
addReq(
  "REQ-026",
  `${R}:31,259 (R13 wave 2)`,
  "The system shall preserve goal, acceptance, plan, entities and claims through compaction.",
  "risk",
  "WS-D",
  "bun test packages/core/src/internal/context.test.ts (retention assertions)",
  "pending (partial: context.ts:72-91)",
);
addReq(
  "REQ-027",
  `${R}:32,157-159,257 (R14 wave 1)`,
  "The system shall serialize mutations per entity and sequence events.",
  "risk",
  "WS-A",
  "bun test packages/core/src/internal/concurrency.test.ts",
);
addReq(
  "REQ-028",
  `${R}:33,164-166,259 (R15 wave 2)`,
  "The system shall report eval mean and variance on clean sandboxes with versioned sets.",
  "risk",
  "WS-A",
  "bun evals/runner.ts --report-variance",
);
addReq(
  "REQ-029",
  `${R}:34,173,259 (R16 wave 2)`,
  "The system shall enforce token and latency budgets in CI.",
  "risk",
  "WS-D",
  "bun scripts/check-perf-budgets.ts against recorded baseline",
);
addReq(
  "REQ-030",
  `${R}:35,259 (R17 wave 2)`,
  "The system shall cap cost per turn and per task.",
  "risk",
  "WS-A",
  "bun test packages/core/src/internal/agent.test.ts (cost cap case)",
);
addReq(
  "REQ-031",
  `${R}:36,186,261 (R18 wave 3)`,
  "The system shall support routing shadow mode and a global off switch.",
  "risk",
  "WS-D",
  "bun test packages/connect/src/registry.test.ts (shadow and off modes)",
);
addReq(
  "REQ-032",
  `${R}:37,259 (R19 wave 2)`,
  "The system shall negotiate protocol versions and refuse incompatible combinations.",
  "risk",
  "WS-B",
  "bun test packages/core/src/protocols/handshake.test.ts",
);
addReq(
  "REQ-033",
  `${R}:38,259 (R20 wave 2)`,
  "The system shall keep providers swappable behind a tested port.",
  "risk",
  "WS-D",
  "bun test packages/core/src/providers/scripted.test.ts and evals/runner.test.ts",
  "satisfied-by-existing (packages/core/src/providers/scripted.ts, evals/runner.ts)",
);
addReq(
  "REQ-034",
  `${R}:39,208-210,259 (R21 wave 2)`,
  "The system shall use one Session Protocol across surfaces with a conformance suite.",
  "risk",
  "WS-B",
  "bun test evals/surface-conformance.test.ts",
);
addReq(
  "REQ-035",
  `${R}:40,261 (R22 wave 3)`,
  "The system shall reject a pack without tests and evals.",
  "risk",
  "WS-C",
  "bun scripts/check-pack-evals.ts",
);
addReq(
  "REQ-036",
  `${R}:41,222,261 (R23 wave 3)`,
  "The system shall compare manifests and the import graph with reality in CI.",
  "risk",
  "WS-H",
  "bun run modules && bun run boundaries && bun run docs:check",
  "pending (partial: scripts/check-modules.ts:25-46, docs:check reports stale files)",
);
addReq(
  "REQ-037",
  `${R}:42,228,257 (R24 wave 1)`,
  "The system shall add a regression test per fix and enforce hooks on main.",
  "risk",
  "WS-H",
  "bun scripts/check-test-integrity.ts and lefthook gate output",
  "pending (partial: lefthook.yml:3-23)",
);
addReq(
  "REQ-038",
  `${R}:43,261 (R25 wave 3)`,
  "The system shall record license and data-handling decisions.",
  "risk",
  "WS-E",
  "bun scripts/check-licenses.ts",
);
addReq(
  "REQ-039",
  `${R}:44,245,259 (R26 wave 2)`,
  "The system shall scope allow-always approvals with expiry and ledger entries.",
  "risk",
  "WS-C",
  "bun test packages/core/src/internal/approval.test.ts (expiry case)",
);
addReq(
  "REQ-040",
  `${R}:45,261 (R27 wave 3)`,
  "The system shall keep complexity off the default user path.",
  "risk",
  "WS-E",
  "bun test apps/cli/src/tui/first-run.test.tsx",
);

const phases: Array<[string, string, string]> = [
  [
    "P0",
    "Hardened baseline: invariant, fault-injection and eval gates",
    "bun evals/runner.ts --smoke && bun test packages/core/src/internal/invariants.test.ts",
  ],
  [
    "P1",
    "Thin ontology with core and code-workspace packs",
    "bun test packages/core/src/ontology/*.test.ts && bun test packages/core/src/internal/invariants.test.ts",
  ],
  [
    "P2",
    "Claims, verification and ledger-derived report",
    "bun test packages/core/src/verify/verify.test.ts && bun scripts/check-report.ts",
  ],
  [
    "P3",
    "Projection, router and deterministic compaction",
    "bun test packages/core/src/internal/context.test.ts && bun scripts/check-perf-budgets.ts",
  ],
  [
    "P4",
    "Structured plan validation before execution",
    "bun test packages/core/src/internal/plan.test.ts",
  ],
  [
    "P5",
    "Client/server hardening and stable protocol v1",
    "bun test evals/surface-conformance.test.ts && bun test evals/golden-transcripts.test.ts",
  ],
  [
    "P6",
    "MCP tier 1, tier 2 manifests and instruction loader",
    "bun test packages/core/src/internal/tools/mcp-tier.test.ts",
  ],
  [
    "P7",
    "Trust labels and injection defense",
    "bun test evals/injection.test.ts",
  ],
  [
    "P8",
    "Additional packs and scoped subagents",
    "bun test evals/pack-sets.test.ts && bun test evals/subagent-handoff.test.ts",
  ],
  ["P9", "Ontology on/off A/B proof", "bun evals/runner.ts --compare --runs 5"],
];
phases.forEach(([id, text, verify], i) =>
  addReq(
    `REQ-${String(41 + i).padStart(3, "0")}`,
    `${A}:${897 + i} (roadmap ${id})`,
    `The system shall complete phase ${id}: ${text}.`,
    "roadmap",
    i === 0
      ? "WS-A"
      : i <= 3
        ? "WS-C"
        : i === 4
          ? "WS-D"
          : i === 5
            ? "WS-B"
            : i <= 7
              ? "WS-E"
              : "WS-F",
    verify,
    id === "P0" ? "pending (partial work carried over)" : "planned-only",
  ),
);

const surfaces: Array<[string, string, string]> = [
  [
    "S0",
    "Extract Session and Execution protocols as interfaces and build a fake surface harness",
    "bun test packages/core/src/protocols/*.test.ts && bun test evals/surface-conformance.test.ts",
  ],
  [
    "S1",
    "Terminal tranche TUI, one-shot CLI and headless CI",
    "bun test evals/surface-conformance.test.ts --surface terminal",
  ],
  [
    "S2",
    "Embedded SDK using public entry points only",
    "bun test evals/surface-conformance.test.ts --surface sdk",
  ],
  [
    "S3",
    "Local server and web client with observer mode",
    "bun test evals/surface-conformance.test.ts --surface web",
  ],
  [
    "S4",
    "Container sandbox backend and Execution Protocol worker",
    "bun test evals/backend-conformance.test.ts --backend container",
  ],
  [
    "S5",
    "Desktop wrapper reusing the web client",
    "bun test evals/surface-conformance.test.ts --surface desktop",
  ],
  [
    "S6",
    "Cloud control plane with tenant isolation and quotas",
    "bun test evals/backend-conformance.test.ts --backend cloud",
  ],
  [
    "S7",
    "Mobile client and editor integration",
    "bun test evals/surface-conformance.test.ts --surface mobile,editor",
  ],
  [
    "S8",
    "VM backends and long-lived environments",
    "bun test evals/backend-conformance.test.ts --backend vm",
  ],
];
surfaces.forEach(([id, text, verify], i) =>
  addReq(
    `REQ-${String(51 + i).padStart(3, "0")}`,
    `${S}:${227 + i} (${id})`,
    `The system shall implement tranche ${id}: ${text}.`,
    "surface",
    i === 0 || i === 1
      ? "WS-B"
      : i === 6 || i === 7 || i === 8
        ? "WS-F"
        : "WS-B",
    verify,
    "planned-only",
  ),
);

const perf: Array<[string, string]> = [
  [
    "Framework overhead p95 under 50 ms per turn excluding model and tool time",
    "bun scripts/check-perf-budgets.ts --metric overhead-p95",
  ],
  [
    "Time to first visible output under 300 ms from keypress, on top of model time",
    "bun scripts/check-perf-budgets.ts --metric first-output",
  ],
  [
    "Client connects to a warm server near-instantly",
    "bun scripts/check-perf-budgets.ts --metric connect",
  ],
  [
    "Extra tokens per turn capped against the ontology-off baseline (10 percent until measured)",
    "bun scripts/check-perf-budgets.ts --metric tokens-per-turn",
  ],
  [
    "Net cost per solved task lower than baseline",
    "bun evals/runner.ts --compare --metric cost-per-task",
  ],
  [
    "Tool output capped with no raw 5000-line dump",
    "bun test packages/core/src/internal/tools/output-cap.test.ts",
  ],
  [
    "Benchmark harness built first with pseudo-terminal, scripted provider and memory from /proc/<pid>/status",
    "bun scripts/bench-harness.ts --self-check",
  ],
  [
    "Baseline recorded before any optimization",
    "cat .agents/work/benchmark-baseline.md with captured command output",
  ],
  [
    "Client idle memory 70 MB or less",
    "bun scripts/check-perf-budgets.ts --metric client-idle-rss",
  ],
  [
    "Client peak memory during a long streamed response 110 MB or less",
    "bun scripts/check-perf-budgets.ts --metric client-peak-rss",
  ],
  [
    "First-frame ceiling set from measurement",
    "cat .agents/work/benchmark-baseline.md with first-frame value",
  ],
  [
    "Kernel memory growth checked over a 200-turn session",
    "bun scripts/bench-harness.ts --turns 200",
  ],
];
perf.forEach(([text, verify], i) =>
  addReq(
    `REQ-${String(60 + i).padStart(3, "0")}`,
    `${L}:${44 + Math.min(i, 5)}; process model brief: budgets`,
    `The system shall meet: ${text}.`,
    "performance",
    i >= 8 ? "WS-B" : "WS-D",
    verify,
    "pending",
  ),
);

const bars: Array<[string, string, string, string]> = [
  [
    "S1",
    "dependency boundary rule and no direct filesystem or process access outside one runtime module",
    "bun scripts/check-runtime-confinement.ts && bun run boundaries",
    "WS-A",
  ],
  [
    "S2",
    "one policy choke point that every action passes through, including plugins and adapters",
    "bun test packages/core/src/internal/tools/pep.test.ts",
    "WS-C",
  ],
  [
    "S3",
    "explicit versioned schema-defined protocols validated at the boundary with contract tests, golden transcripts and an ADR of JSON-RPC 2.0, JSON Schema, semver, MCP and LSP",
    "bun test packages/core/src/protocols/*.test.ts && bun test evals/golden-transcripts.test.ts && cat docs/adr-protocol.md",
    "WS-B",
  ],
  [
    "S4",
    "deterministic core testable with a scripted provider, fault injection and invariant-violation tests",
    "bun test evals/fault-injection.test.ts && bun test packages/core/src/internal/invariants.test.ts",
    "WS-A",
  ],
  [
    "S5",
    "typed error taxonomy with model-readable and user-readable messages",
    "bun test packages/core/src/errors.test.ts",
    "WS-A",
  ],
  [
    "S6",
    "structured ledger, replay, token and latency attribution",
    "bun scripts/replay.ts --session <fixture> --verify",
    "WS-C",
  ],
  [
    "S7",
    "trust labels, secret handling, sandbox and authentication plans for remote surfaces",
    "bun test evals/injection.test.ts && cat docs/security-plan.md",
    "WS-E",
  ],
  [
    "S8",
    "CLI launcher, long-lived kernel and thin disposable TUI over a local socket with measured resource budgets",
    "bun scripts/bench-harness.ts --self-check && bun test evals/process-model.test.ts",
    "WS-B",
  ],
  [
    "S9",
    "ADRs in decisions.tsv, manifests synchronized with real structure, hooks and CI gates, code owners for core packages",
    "bun run modules && bun run boundaries && bun run docs:check && test -f .github/CODEOWNERS",
    "WS-H",
  ],
  [
    "S10",
    "domain packs and adapters registered through the same policy gate",
    "bun test packages/core/src/internal/tools/pep.test.ts --plugins",
    "WS-C",
  ],
  [
    "S11",
    "docs and code stay in sync, checked by a script",
    "bun run docs:check && bun scripts/check-manifest-sync.ts",
    "WS-H",
  ],
];
bars.forEach(([id, text, verify, ws], i) =>
  addReq(
    `REQ-${String(72 + i).padStart(3, "0")}`,
    `${B} ${id}`,
    `The system shall meet strength bar ${id}: ${text}.`,
    "strength-bar",
    ws,
    verify,
    "pending",
  ),
);

const processReqs: Array<[string, string]> = [
  [
    "a CLI launcher starts or attaches to a long-lived kernel and starts a thin TUI client over a local socket",
    "bun test evals/process-model.test.ts (launch, attach and socket cases)",
  ],
  [
    "closing the TUI does not end the session",
    "bun test evals/process-model.test.ts (TUI close, kernel alive, reconnect)",
  ],
  [
    "the client holds no agent logic",
    "bun scripts/check-runtime-confinement.ts --client",
  ],
  [
    "the client keeps only a window of recent messages",
    "bun test apps/cli/src/tui/transcript-window.test.ts (bounded window)",
  ],
  [
    "streamed tokens are batched to about 30 renders per second",
    "bun scripts/bench-harness.ts --metric render-rate",
  ],
  [
    "heavy modules are loaded lazily",
    "bun scripts/bench-harness.ts --metric lazy-imports",
  ],
  [
    "the client paints a first frame before the connection completes",
    "bun scripts/bench-harness.ts --metric first-frame",
  ],
  [
    "the client idle memory budget is at most 70 MB and peak at most 110 MB",
    "bun scripts/check-perf-budgets.ts --metric client-idle-rss,client-peak-rss",
  ],
  [
    "kernel memory growth is checked over a 200-turn session",
    "bun scripts/bench-harness.ts --turns 200",
  ],
];
processReqs.forEach(([text, verify], i) =>
  addReq(
    `REQ-${String(83 + i).padStart(3, "0")}`,
    "process model brief; ARCHITECTURE.md:365-380",
    `The system shall ensure ${text}.`,
    "process-model",
    "WS-B",
    verify,
    "pending",
  ),
);

const gates: Array<[string, string]> = [
  [
    "zero open P0 findings from the core audit",
    "cat docs/core-audit.md with status zero P0 and bun test packages/core/src/internal/invariants.test.ts",
  ],
  ["fault-injection suite green", "bun test evals/fault-injection.test.ts"],
  [
    "invariant suite green and rollback works every time",
    "bun test packages/core/src/internal/invariants.test.ts && bun test packages/core/src/internal/checkpoint.test.ts",
  ],
  [
    "eval pass rate stable across at least five consecutive runs",
    "bun evals/runner.ts --runs 5 --smoke",
  ],
  [
    "long-session context test passes",
    "bun scripts/bench-harness.ts --turns 200 && bun test packages/core/src/internal/context.test.ts",
  ],
  [
    "full session replays identically from its log",
    "bun scripts/replay.ts --session <fixture> --verify",
  ],
  ["no open P0 or P1 interface findings", "bun scripts/verify-interface.ts"],
];
gates.forEach(([text, verify], i) =>
  addReq(
    `REQ-${String(92 + i).padStart(3, "0")}`,
    `${H}:${491 + i} (dogfooding gate ${i + 1})`,
    `The system shall satisfy the dogfooding gate: ${text}.`,
    "dogfooding",
    i === 1 || i === 2 ? "WS-A" : i === 6 ? "WS-B" : "WS-D",
    verify,
    "pending",
  ),
);

addReq(
  "REQ-099",
  "P1 preserve; mission H5",
  "The system shall preserve every artifact from earlier work with a recorded disposition and no deletion.",
  "governance",
  "WS-H",
  "cat .agents/work/preservation.md and git diff ba909fb..HEAD --name-only",
);
addReq(
  "REQ-100",
  "P7; STACK-GROUNDING.md:250-253",
  "The system shall record a decision before any dependency install, upgrade or removal.",
  "governance",
  "WS-H",
  "cat decisions.tsv with the install-repair row and bun run scripts/verify-stack.ts",
  "pending (blocker: incomplete node_modules)",
);
addReq(
  "REQ-101",
  "H4 confirmed defect; tool-call-model.ts:2",
  "The system shall import only exports that exist in @morse/ui.",
  "defect",
  "WS-H",
  "bun test apps/cli/src/tui/components/tool-call-model.test.ts",
  "pending",
);
addReq(
  "REQ-102",
  "bun run docs:check output",
  "The system shall keep generated docs in sync with their generators.",
  "defect",
  "WS-H",
  "bun run docs:check",
  "pending",
);
addReq(
  "REQ-103",
  "STACK-GROUNDING.md:109-126",
  "The system shall run the stack verifier at session start, pre-commit and in CI.",
  "governance",
  "WS-H",
  "bun run scripts/verify-stack.ts && grep stack:verify lefthook.yml .github/workflows/ci.yml",
  "pending (partial: wiring exists at package.json:15, lefthook.yml:8-9, ci.yml:16)",
);
addReq(
  "REQ-104",
  "STACK-GROUNDING.md:93-94",
  "The system shall declare every bare import in the nearest package.json and add no dependency without a decision record.",
  "governance",
  "WS-H",
  "bun run scripts/verify-stack.ts --no-imports && bun scripts/check-decisions.ts",
  "pending (partial: strict probe false positives at scripts/verify-stack-lib.test.ts:12,13,43,56)",
);
addReq(
  "REQ-105",
  "R23; decisions.tsv stale paths",
  "The system shall keep decision records pointing at paths that exist.",
  "governance",
  "WS-H",
  "bun scripts/check-decisions.ts",
  "pending",
);
addReq(
  "REQ-106",
  "H6 corrections",
  "The system shall keep stack facts and manifest corrections dated and non-weakening.",
  "governance",
  "WS-H",
  "cat .agents/work/stack-reverify.md && bun run scripts/verify-stack.ts",
  "pending",
);

let reqMd = `# Requirements (Phase 1, additive)\n\nBase: no prior requirements.md existed. IDs REQ-001 onward are new and stable. \`satisfied-by-existing\` marks work already in the repository; it is not a claim that a gate passed in this workspace.\n\n| ID | Source | Requirement | Type | Workstream | Verification method | Status |\n|---|---|---|---|---|---|---|\n`;
for (const r of req)
  reqMd += `| ${r.id} | ${r.source} | ${r.text} | ${r.type} | ${r.ws} | ${r.verify} | ${r.status} |\n`;
writeFileSync(join(out, "requirements.md"), reqMd);

type Slice = {
  id: string;
  title: string;
  ws: string;
  epic: string;
  reqs: string;
  deps: string;
  files: string;
  first: string;
  approach: string;
  accept: string;
  size: string;
  risk: string;
  status: string;
  sections: string;
  rollback: string;
  out: string;
};

const sl: Slice[] = [];
const addSlice = (
  id: string,
  title: string,
  ws: string,
  epic: string,
  reqs: string,
  deps: string,
  files: string,
  first: string,
  approach: string,
  accept: string,
  size: string,
  risk: string,
  status: string,
  sections: string,
  rollback: string,
  out: string,
) =>
  sl.push({
    id,
    title,
    ws,
    epic,
    reqs,
    deps,
    files,
    first,
    approach,
    accept,
    size,
    risk,
    status,
    sections,
    rollback,
    out,
  });

addSlice(
  "H-01",
  "Obtain decision and repair the incomplete install",
  "WS-H",
  "Install and verification baseline",
  "REQ-100,REQ-103",
  "none",
  "decisions.tsv; .agents/work/install-decision.md",
  "A probe that resolves typescript, ink and react from package.json and fails while node_modules is incomplete.",
  "Add a decision record with reason, alternatives and rollback. Do not install until approved by the owner. After approval run bun install --frozen-lockfile and re-run the gate.",
  "bun run scripts/verify-stack.ts && bun run check && bun run dup",
  "1 file + 1 record",
  "high",
  "blocked on owner approval",
  "STACK-GROUNDING.md:94,250-253",
  "Remove the decision record only if the owner declines; no code changes.",
  "No dependency upgrade, no lockfile edit.",
);
addSlice(
  "H-02",
  "Fix the non-existent toolDetailLimit import",
  "WS-H",
  "Committed defect ratification",
  "REQ-101",
  "H-01",
  "apps/cli/src/tui/components/tool-call-model.ts; apps/cli/src/tui/components/tool-call-model.test.ts",
  "A test that imports the module and asserts toolDetailLines returns the expected detail for a read call.",
  "Replace the missing import with the real helper from @morse/ui, or remove the argument if the helper is unnecessary. No other TUI file changes.",
  "bun test apps/cli/src/tui/components/tool-call-model.test.ts && bun run boundaries",
  "2 files",
  "medium",
  "pending",
  "ARCHITECTURE.md:878-887",
  "git revert of this slice restores the broken import; the prior artifact remains in git history.",
  "No layout or styling changes.",
);
addSlice(
  "H-03",
  "Regenerate stale generated docs",
  "WS-H",
  "Committed defect ratification",
  "REQ-102,REQ-036",
  "H-01",
  "docs/generated-modules.md; docs/generated-status.md; scripts/boundary-rules.generated.ts",
  "Run bun run docs:check and capture the stale-file list before regeneration.",
  "Run bun run docs:generate, then verify with bun run docs:check. Record which generator owns each file.",
  "bun run docs:check",
  "3 generated files",
  "medium",
  "pending",
  "R23; scripts/generate.ts:195-201",
  "git revert of this slice restores the previous generated content.",
  "No hand editing of generated files.",
);
addSlice(
  "H-04",
  "Add dated corrections to the stack facts ledger",
  "WS-H",
  "Stack reconciliation",
  "REQ-106",
  "H-01",
  ".agents/stack.facts.md",
  "A check that no correction removes or weakens a row and that each correction has a date.",
  "Append correction rows for F-021, F-024, F-030, F-032, F-033, F-034, F-035 and UNVERIFIABLE notes for F-003 to F-005 and F-037. Keep originals.",
  "cat .agents/work/stack-reverify.md && bun run scripts/verify-stack.ts",
  "1 file",
  "low",
  "pending",
  "STACK-GROUNDING.md:86,103",
  "git revert of this slice restores the uncorrected ledger; the corrections stay in stack-reverify.md.",
  "Do not change the manifest or checker.",
);
addSlice(
  "H-05",
  "Ratify the scripted provider with a parity test",
  "WS-H",
  "Out-of-scope ratification",
  "REQ-033,REQ-004",
  "H-01",
  "packages/core/src/providers/scripted.test.ts; packages/core/src/providers/index.ts",
  "A test that runs the same scripted turn twice and asserts identical event order.",
  "Keep the provider as is. Add a parity test proving scripted and in-process providers expose the same event shape. Record the ratification in decisions.tsv.",
  "bun test packages/core/src/providers/scripted.test.ts && bun run boundaries",
  "2 files + 1 decision row",
  "medium",
  "pending (carried over 4e3782f)",
  "H4 scope audit",
  "git revert of this slice removes only the parity test and decision row.",
  "No changes to provider behavior.",
);
addSlice(
  "H-06",
  "Ratify the claim and evidence ledger",
  "WS-H",
  "Out-of-scope ratification",
  "REQ-011,REQ-023",
  "H-01",
  "packages/core/src/verify/verify.test.ts",
  "A test that a claim with a missing evidence id resolves to unsupported.",
  "Keep the ledger implementation. Add a test for missing evidence and a decision record that the ledger is the completion gate.",
  "bun test packages/core/src/verify/verify.test.ts",
  "2 files",
  "medium",
  "pending (carried over 9c6f62f)",
  "ARCHITECTURE.md:595-597",
  "git revert of this slice removes only the added test and decision row.",
  "No ledger API change.",
);
addSlice(
  "H-07",
  "Ratify completion gating in the agent loop",
  "WS-H",
  "Out-of-scope ratification",
  "REQ-011,REQ-004",
  "H-05,H-06",
  "packages/core/src/internal/agent.test.ts; decisions.tsv",
  "A test that a run with an unsupported claim does not report completion.",
  "Keep the existing gate. Add the failing-case test and a decision record.",
  "bun test packages/core/src/internal/agent.test.ts",
  "2 files",
  "medium",
  "pending (carried over 0b938d7)",
  "ARCHITECTURE.md:273,527",
  "git revert removes the added test and decision row only.",
  "No loop behavior change.",
);
addSlice(
  "H-08",
  "Ratify the eval harness with a variance report",
  "WS-H",
  "Out-of-scope ratification",
  "REQ-015,REQ-028",
  "H-05",
  "evals/runner.test.ts; decisions.tsv",
  "A test that two runs with the same scripted provider produce the same pass set.",
  "Keep the harness. Add a variance assertion and record the ratification.",
  "bun test evals/runner.test.ts && bun evals/runner.ts --smoke",
  "2 files",
  "medium",
  "pending (carried over 2d053a5)",
  "H4 scope audit",
  "git revert removes the added assertions and decision row.",
  "No new eval tasks beyond the existing smoke set.",
);
addSlice(
  "H-09",
  "Ratify the world model foundation",
  "WS-H",
  "Out-of-scope ratification",
  "REQ-024,REQ-002",
  "H-06",
  "packages/core/src/ontology/world-model.test.ts; decisions.tsv",
  "A test that a fact whose source hash changed is stale.",
  "Keep the world model. Add the drift test and record that this is the thin ontology base.",
  "bun test packages/core/src/ontology/world-model.test.ts",
  "2 files",
  "medium",
  "pending (carried over 3902258)",
  "ARCHITECTURE.md:248-250,898",
  "git revert removes only the added test and decision row.",
  "No new ontology entity types.",
);
addSlice(
  "H-10",
  "Ratify TUI signal handling",
  "WS-H",
  "Out-of-scope ratification",
  "REQ-010",
  "H-01",
  "apps/cli/src/tui/shell/signals.test.ts; decisions.tsv",
  "A PTY probe that sends SIGTERM and asserts the terminal is restored.",
  "Keep the handlers. Add the PTY assertion and decision record.",
  "bun test apps/cli/src/tui/shell/signals.test.ts && bun scripts/verify-interface.ts",
  "2 files + 1 probe",
  "medium",
  "pending (carried over 2af00af)",
  "ARCHITECTURE.md:526",
  "git revert removes only the added probe and decision row.",
  "No new signal behavior.",
);
addSlice(
  "H-11",
  "Ratify TUI layout changes with an interface gate",
  "WS-H",
  "Out-of-scope ratification",
  "REQ-040",
  "H-01",
  "apps/cli/src/tui/layout-alignment.test.tsx; scripts/verify-interface.ts",
  "A rendering assertion on sidebar width and content width at two terminal sizes.",
  "Keep the layout. Add the regression assertions and record the score before and after.",
  "bun scripts/verify-interface.ts && bun test apps/cli/src/tui/layout-alignment.test.tsx",
  "2 files",
  "high",
  "pending (carried over df75f7a)",
  "ARCHITECTURE.md:435-439",
  "git revert removes only the added assertions.",
  "No visual redesign in this slice.",
);
addSlice(
  "H-12",
  "Ratify type-ahead input",
  "WS-H",
  "Out-of-scope ratification",
  "REQ-087",
  "H-10",
  "apps/cli/src/tui/input/type-ahead.test.ts; decisions.tsv",
  "A test that keys typed during a run are queued and replayed in order.",
  "Keep the queue. Add the ordering test and decision record.",
  "bun test apps/cli/src/tui/input/type-ahead.test.ts",
  "2 files",
  "medium",
  "pending (carried over 4ba2d5d)",
  "ARCHITECTURE.md:435-439",
  "git revert removes only the added test and decision row.",
  "No new keybindings.",
);
addSlice(
  "H-13",
  "Ratify code-block highlighting",
  "WS-H",
  "Out-of-scope ratification",
  "REQ-040",
  "H-11",
  "apps/cli/src/tui/components/code-highlight.test.ts; decisions.tsv",
  "A test that a fenced block with a language tag renders the expected spans.",
  "Keep the helper. Add the regression test and decision record.",
  "bun test apps/cli/src/tui/components/code-highlight.test.ts",
  "2 files",
  "low",
  "pending (carried over 80edf3f)",
  "ARCHITECTURE.md:435-439",
  "git revert removes only the added test and decision row.",
  "No markdown parser changes.",
);
addSlice(
  "H-14",
  "Ratify hooks and CI wiring with a decision record",
  "WS-H",
  "Out-of-scope ratification",
  "REQ-037,REQ-103",
  "H-01",
  "decisions.tsv; lefthook.yml; .github/workflows/ci.yml",
  "A check that stack:verify appears in package.json, lefthook.yml and ci.yml with the same command.",
  "Keep the wiring. Add a decision record explaining why config changed outside the initial discovery scope.",
  "grep -n stack:verify package.json lefthook.yml .github/workflows/ci.yml && bun run scripts/verify-stack.ts",
  "1 file + 2 read-only checks",
  "medium",
  "pending (carried over e49ab37)",
  "STACK-GROUNDING.md:238-242",
  "git revert removes the decision row only; the wiring stays.",
  "No hook or CI command changes.",
);
addSlice(
  "H-15",
  "Repair stale decision pointers",
  "WS-H",
  "Hygiene",
  "REQ-105",
  "H-04",
  "decisions.tsv",
  "A script that extracts path-like tokens and fails on paths that do not exist.",
  "Update only pointers that moved from packages/cli or packages/server to apps/cli or apps/server, and drop local Temp pointers with a dated note.",
  "bun scripts/check-decisions.ts",
  "1 file + 1 script",
  "low",
  "pending",
  "R23; decisions.tsv:13,17,27,98,102",
  "git revert restores the old pointers.",
  "No decision content is deleted without a note.",
);
addSlice(
  "H-16",
  "Add a test-integrity gate",
  "WS-H",
  "Hygiene",
  "REQ-012,REQ-037",
  "H-08",
  "scripts/check-test-integrity.ts; lefthook.yml",
  "A test that deleting a test file from the baseline manifest fails the checker.",
  "Generate a baseline manifest at ba909fb plus every added test file. Fail when a listed test is missing or its test count decreases.",
  "bun scripts/check-test-integrity.ts && bun test scripts/check-test-integrity.test.ts",
  "2 files",
  "medium",
  "pending",
  "ARCHITECTURE.md:528,611-615",
  "git revert removes the checker; the baseline file stays as an artifact.",
  "No test may be deleted in this slice.",
);
addSlice(
  "H-17",
  "Add manifest and documentation sync check",
  "WS-H",
  "Hygiene",
  "REQ-036,REQ-099,REQ-104,REQ-105,REQ-106",
  "H-03,H-15",
  "scripts/check-manifest-sync.ts; scripts/check-manifest-sync.test.ts",
  "A test that a manifest entry for a removed module fails the check.",
  "Compare modules.json, architecture.json and .agents/work/00-orientation.md module paths against the tree, and compare stack facts rows against package manifests.",
  "bun scripts/check-manifest-sync.ts && bun run modules && bun run docs:check",
  "2 files",
  "medium",
  "pending",
  "R23; ARCHITECTURE.md:878-887",
  "git revert removes the checker only.",
  "No manifest content changed by this slice.",
);

aSlices.forEach(
  ([id, title, reqs, deps, files, first, approach, accept, out]) =>
    addSlice(
      id,
      title,
      "WS-A",
      id.startsWith("A-01") || id.startsWith("A-02")
        ? "Policy and runtime foundation"
        : "Reliability baseline",
      reqs,
      deps,
      files,
      first,
      approach,
      accept,
      "<=4 files, <=280 lines",
      "high",
      "pending",
      "ARCHITECTURE.md:280-355,515-529",
      "git revert of this slice restores the previous state; no legacy path is deleted here.",
      out,
    ),
);

bSlices.forEach(
  ([id, title, reqs, deps, files, first, approach, accept, out]) =>
    addSlice(
      id,
      title,
      "WS-B",
      id <= "B-07" ? "Protocol extraction" : "Process model",
      reqs,
      deps,
      files,
      first,
      approach,
      accept,
      "<=4 files, <=300 lines",
      "high",
      "pending",
      "ARCHITECTURE.md:365-439; Interaction Surfaces...md:227-237",
      "git revert of this slice restores the prior path; no legacy path is deleted.",
      out,
    ),
);

cSlices.forEach(
  ([id, title, reqs, deps, files, first, approach, accept, out]) =>
    addSlice(
      id,
      title,
      "WS-C",
      "Thin ontology",
      reqs,
      deps,
      files,
      first,
      approach,
      accept,
      "<=4 files, <=280 lines",
      "medium",
      "pending",
      "ARCHITECTURE.md:192-261,898-899",
      "git revert of this slice restores the prior state; no legacy code is deleted.",
      out,
    ),
);

dSlices.forEach(
  ([id, title, reqs, deps, files, first, approach, accept, out]) =>
    addSlice(
      id,
      title,
      "WS-D",
      "Efficiency",
      reqs,
      deps,
      files,
      first,
      approach,
      accept,
      "<=3 files, <=250 lines",
      "medium",
      "pending",
      "Latency...md:18-31,44-50",
      "git revert of this slice restores the prior state.",
      out,
    ),
);

eSlices.forEach(
  ([id, title, reqs, deps, files, first, approach, accept, out]) =>
    addSlice(
      id,
      title,
      "WS-E",
      "Trust and context",
      reqs,
      deps,
      files,
      first,
      approach,
      accept,
      "<=3 files, <=250 lines",
      "medium",
      "pending",
      "ARCHITECTURE.md:539-563; Risk Register...md:90-92,127-129",
      "git revert of this slice restores the prior state.",
      out,
    ),
);

addSlice(
  "F-01",
  "Plan later surfaces and backends S3-S8",
  "WS-F",
  "",
  "REQ-053,REQ-054,REQ-055,REQ-056,REQ-057,REQ-058,REQ-059",
  "B-14",
  ".agents/work/followups.md; docs/surface-backend-plan.md",
  "A check that every planned slice names its wave gate and conformance suite.",
  "Plan only. Do not implement a remote surface, desktop wrapper, cloud control plane, mobile client or VM backend before the approved workstreams are done.",
  "cat docs/surface-backend-plan.md && grep -n 'S3\\|S4\\|S5\\|S6\\|S7\\|S8' .agents/work/followups.md",
  "2 documents",
  "low",
  "planned-only",
  "Interaction Surfaces...md:230-237",
  "Planning artifact only; no code to revert.",
  "No implementation of any later surface.",
);

addSlice(
  "A-17",
  "Validate structured plans before execution",
  "WS-A",
  "Reliability baseline",
  "REQ-045",
  "A-09",
  "packages/core/src/internal/plan.ts; packages/core/src/internal/plan.test.ts",
  "A test that a plan with an unmet precondition is rejected before any tool call.",
  "Parse planner output into a typed plan and check preconditions before the Act step. Return a structured rejection reason.",
  "bun test packages/core/src/internal/plan.test.ts && bun test packages/core/src/internal/agent.test.ts",
  "<=3 files, <=250 lines",
  "high",
  "pending",
  "ARCHITECTURE.md:341-354,901",
  "git revert of this slice restores the prior loop; no legacy path is deleted.",
  "No planner prompt change.",
);
addSlice(
  "D-07",
  "Compare ontology on and off with five runs",
  "WS-D",
  "Efficiency",
  "REQ-050,REQ-064",
  "D-06",
  "evals/compare.ts; evals/compare.test.ts; docs/ab-report.md",
  "A test that the comparison runs the same task set five times in each mode.",
  "Measure cost per solved task and token overhead with the scripted provider. Record wins or a documented redesign.",
  "bun evals/runner.ts --compare --runs 5 && cat docs/ab-report.md",
  "<=3 files, <=250 lines",
  "medium",
  "pending",
  "ARCHITECTURE.md:619-624,906; Risk Register...md:63-65",
  "git revert of this slice removes only the comparison harness and report.",
  "No ontology behavior change.",
);

const extra: Record<string, string> = {
  "A-07": "REQ-094",
  "A-12": "REQ-093",
  "A-13": "REQ-041,REQ-075,REQ-092",
  "A-15": "REQ-076",
  "A-16": "REQ-073",
  "B-06": "REQ-074",
  "B-08": "REQ-067",
  "B-11": "REQ-062",
  "B-12": "REQ-046,REQ-052,REQ-079",
  "B-13": "REQ-061,REQ-070,REQ-071",
  "B-14": "REQ-078,REQ-098",
  "C-04": "REQ-042",
  "C-06": "REQ-043",
  "C-07": "REQ-077,REQ-096",
  "C-08": "REQ-081",
  "D-05": "REQ-044,REQ-063,REQ-095",
  "E-03": "REQ-048",
  "F-01":
    "REQ-047,REQ-049,REQ-053,REQ-054,REQ-055,REQ-056,REQ-057,REQ-058,REQ-059",
  "H-08": "REQ-097",
  "H-17": "REQ-080,REQ-082",
};
for (const s of sl) {
  const more = extra[s.id];
  if (more)
    s.reqs = [...new Set([...s.reqs.split(","), ...more.split(",")])]
      .sort()
      .join(",");
}

const carried: Record<string, string> = {
  "H-05": "4e3782f",
  "H-06": "9c6f62f",
  "H-07": "0b938d7",
  "H-08": "2d053a5",
  "H-09": "3902258",
  "H-10": "2af00af",
  "H-11": "df75f7a",
  "H-12": "4ba2d5d",
  "H-13": "80edf3f",
  "H-14": "e49ab37",
};
for (const s of sl)
  if (carried[s.id])
    s.status = `done (carried over) ${carried[s.id]}; paths and dates in .agents/work/session-recap.md`;

const doneCount = sl.filter((s) => s.status.startsWith("done")).length;
let back = `# Backlog (Phase 2)\n\nGoal -> Workstream -> Epic -> Task -> Slice. Existing work is carried over, never restarted. Slice count: ${sl.length}. Carried over: ${doneCount}.\n\n## Tree\n\n`;
const wss = [...new Set(sl.map((s) => s.ws))];
for (const ws of wss) {
  back += `- **${ws}**\n`;
  const epics = [...new Set(sl.filter((s) => s.ws === ws).map((s) => s.epic))];
  for (const epic of epics) {
    back += `  - ${epic}\n`;
    for (const s of sl.filter((x) => x.ws === ws && x.epic === epic))
      back += `    - ${s.id} ${s.title} (task: implement and verify ${s.id})\n`;
  }
}
back += `\n## Ordered slices\n\n| ID | Title | Workstream | Requirement IDs | Depends on | Size | Risk | Verification command | Status |\n|---|---|---|---|---|---|---|---|---|\n`;
for (const s of sl)
  back += `| ${s.id} | ${s.title} | ${s.ws} | ${s.reqs} | ${s.deps} | ${s.size} | ${s.risk} | ${s.accept} | ${s.status} |\n`;

back += `\n## Traceability matrix\n\n### Requirements to slices\n\n`;
for (const r of req) {
  const ids = sl
    .filter((s) => s.reqs.split(",").some((x) => x.trim() === r.id))
    .map((s) => s.id);
  back += `| ${r.id} | ${ids.length ? ids.join(", ") : "UNMAPPED"} |\n`;
}
back += `\n### Slices to requirements\n\n`;
for (const s of sl) back += `| ${s.id} | ${s.reqs} |\n`;
const unmapped = req.filter(
  (r) => !sl.some((s) => s.reqs.split(",").some((x) => x.trim() === r.id)),
);
back += `\nUnmapped requirements: ${unmapped.length ? unmapped.map((r) => r.id).join(", ") : "none"}.\n`;
writeFileSync(join(out, "backlog.md"), back);

for (const s of sl) {
  const body = `# ${s.id}: ${s.title}\n\n- Workstream: ${s.ws}\n- Epic: ${s.epic}\n- Requirements: ${s.reqs}\n- Depends on: ${s.deps}\n- Status: ${s.status}\n- Document sections: ${s.sections}\n\n## Intent\n\n${s.title}. One intent, one commit, reverted by one git revert.\n\n## Files\n\n${s.files}\n\n## Preconditions\n\n${s.deps === "none" ? "None." : `Slices ${s.deps} are done and their verification is recorded.`} The stack gate is green in the workspace before coding starts.\n\n## Tests first\n\n${s.first}\n\n## Approach\n\n${s.approach}\n\n## Acceptance commands\n\n- ${s.accept.split(" && ").join("\n- ")}\n- bun run scripts/verify-stack.ts\n- bun run check\n- bun run boundaries\n- bun run docs:check\n\n## Rollback note\n\n${s.rollback}\n\n## Out of scope\n\n${s.out}\n`;
  writeFileSync(join(slicesDir, `${s.id}.md`), body);
}

console.log(`requirements: ${req.length}`);
console.log(`slices: ${sl.length}`);
console.log(`carried over: ${doneCount}`);
console.log(`unmapped requirements: ${unmapped.length}`);
