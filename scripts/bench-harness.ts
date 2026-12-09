/**
 * Benchmark harness building block. The memory source is /proc/<pid>/status on
 * Linux. On Windows there is no procfs, so the harness uses the current
 * process RSS and records that choice in the baseline.
 *
 * The CLI drives the evals fake surface (`resolveSurface`) for the requested
 * number of turns and reports measured timings and RSS samples. It does not
 * drive a real terminal, so `renderRate` is measured dispatched turns/sec and
 * `firstFrameMs` is the measured first-turn duration, not a paint time. The
 * `source` field on every result says so. Do not optimize before a baseline
 * is recorded.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { createKernelProcess } from "../packages/core/src/kernel/process";
import { createLocalBackend } from "../packages/core/src/protocols/local-backend";
import { createSessionHandler } from "../packages/core/src/protocols/session-handler";
import type { SessionEvent } from "../packages/core/src/protocols/session";
import { resolveSurface, type FakeSurface } from "../evals/surface-harness";

export type BaselineInput = {
  readonly turns: number;
  readonly firstFrameMs: number;
  readonly renderRate: number;
  readonly clientIdleBytes: number;
  readonly clientPeakBytes: number;
  readonly kernelGrowthBytes: number;
  readonly source: string;
};

export type Baseline = BaselineInput & {
  readonly recordedAt: string;
  readonly platform: string;
};

export type BenchOptions = {
  readonly surface: string;
  readonly turns: number;
  readonly jsonPath?: string;
};

export type BenchResult = Baseline & {
  readonly surface: string;
  readonly totalMs: number;
  readonly eventsReceived: number;
  readonly okTurns: number;
};

export type BenchCliArgs =
  | { readonly kind: "help" }
  | { readonly kind: "error"; readonly message: string }
  | { readonly kind: "run"; readonly options: BenchOptions };

export const DEFAULT_TURNS = 200;
export const DEFAULT_SURFACE = "cli";
export const MAX_TURNS = 100000;

const USAGE = [
  "Usage: bun scripts/bench-harness.ts [--surface <name>] [--turns <n>] [--json [path]]",
  "       bun scripts/bench-harness.ts --self-check",
  `Defaults: --surface ${DEFAULT_SURFACE} --turns ${DEFAULT_TURNS} --json (stdout)`,
  "Surfaces: cli/terminal/tui run the evals fake surface; real runs the actual session handler and kernel in-process; web/desktop are not implemented yet.",
  "--json [path] prints the metrics JSON; with a path it also writes the same JSON there.",
  "Metrics are measured fake-surface dispatch turns/sec and process RSS samples.",
].join("\n");

export function parseProcStatusRss(status: string): number | null {
  const match = /^VmRSS:\s+(\d+)\s+kB/m.exec(status);
  if (!match?.[1]) return null;
  return Number(match[1]) * 1024;
}

export function readRssBytes(pid: number): number {
  if (process.platform === "linux") {
    try {
      const status = readFileSync(join("/proc", String(pid), "status"), "utf8");
      return parseProcStatusRss(status) ?? process.memoryUsage().rss;
    } catch {
      return process.memoryUsage().rss;
    }
  }
  return process.memoryUsage().rss;
}

export function recordBaseline(input: BaselineInput): Baseline {
  return {
    ...input,
    recordedAt: new Date().toISOString(),
    platform: process.platform,
  };
}

function flagValue(
  arg: string,
  flag: "--surface" | "--turns",
  argv: readonly string[],
  index: number,
):
  | { readonly value: string; readonly consumedNext: boolean }
  | { readonly error: string } {
  if (arg.startsWith(`${flag}=`)) {
    const value = arg.slice(flag.length + 1);
    return value === ""
      ? { error: `${flag} requires a value` }
      : { value, consumedNext: false };
  }
  const value = argv[index + 1];
  return value === undefined || value === "" || value.startsWith("--")
    ? { error: `${flag} requires a value` }
    : { value, consumedNext: true };
}

function valueFlagOf(arg: string): "--surface" | "--turns" | undefined {
  if (arg === "--surface" || arg.startsWith("--surface=")) return "--surface";
  if (arg === "--turns" || arg.startsWith("--turns=")) return "--turns";
  return undefined;
}

function parseTurnsValue(
  value: string,
): { readonly turns: number } | { readonly error: string } {
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 1 || parsed > MAX_TURNS) {
    return {
      error: `--turns must be an integer between 1 and ${MAX_TURNS}: ${value}`,
    };
  }
  return { turns: parsed };
}

function takeJsonArg(
  arg: string,
  argv: readonly string[],
  index: number,
):
  | { readonly jsonPath?: string; readonly consumedNext: boolean }
  | { readonly error: string } {
  if (arg.startsWith("--json=")) {
    const value = arg.slice("--json=".length);
    return value === ""
      ? { error: "--json= requires a path or no value" }
      : { jsonPath: value, consumedNext: false };
  }
  const next = argv[index + 1];
  if (next !== undefined && next !== "" && !next.startsWith("--")) {
    return { jsonPath: next, consumedNext: true };
  }
  return { consumedNext: false };
}

function applyValueFlag(
  flag: "--surface" | "--turns",
  value: string,
  state: { surface: string; turns: number },
):
  | { readonly surface: string; readonly turns: number }
  | { readonly error: string } {
  if (flag === "--surface") {
    return { surface: value, turns: state.turns };
  }
  const parsed = parseTurnsValue(value);
  if ("error" in parsed) {
    return { error: parsed.error };
  }
  return { surface: state.surface, turns: parsed.turns };
}

export function parseBenchArgs(argv: readonly string[]): BenchCliArgs {
  let surface = DEFAULT_SURFACE;
  let turns = DEFAULT_TURNS;
  let jsonPath: string | undefined;
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index] ?? "";
    if (arg === "--help" || arg === "-h") {
      return { kind: "help" };
    }
    if (arg === "--self-check") {
      continue;
    }
    if (arg === "--json" || arg.startsWith("--json=")) {
      const taken = takeJsonArg(arg, argv, index);
      if ("error" in taken) {
        return { kind: "error", message: taken.error };
      }
      jsonPath = taken.jsonPath;
      if (taken.consumedNext) {
        index += 1;
      }
      continue;
    }
    const flag = valueFlagOf(arg);
    if (flag === undefined) {
      return { kind: "error", message: `unknown argument: ${arg}` };
    }
    const taken = flagValue(arg, flag, argv, index);
    if ("error" in taken) {
      return { kind: "error", message: taken.error };
    }
    if (taken.consumedNext) {
      index += 1;
    }
    const applied = applyValueFlag(flag, taken.value, { surface, turns });
    if ("error" in applied) {
      return { kind: "error", message: applied.error };
    }
    surface = applied.surface;
    turns = applied.turns;
  }
  return {
    kind: "run",
    options: {
      surface,
      turns,
      ...(jsonPath === undefined ? {} : { jsonPath }),
    },
  };
}

async function dispatchTurn(
  surface: FakeSurface,
  index: number,
): Promise<number> {
  const response = await surface.dispatch({
    jsonrpc: "2.0",
    method: "turn.submit",
    id: index + 1,
    params: { text: `bench turn ${index + 1}` },
  });
  if (response.error !== undefined) {
    throw new Error(
      `turn ${index + 1} failed: ${response.error.code} ${response.error.message}`,
    );
  }
  let events = 0;
  for await (const event of surface.eventsFrom(0)) {
    events += typeof event.seq === "number" ? 1 : 0;
  }
  return events;
}

async function takeEvents(
  stream: AsyncIterable<SessionEvent>,
  count: number,
): Promise<SessionEvent[]> {
  const seen: SessionEvent[] = [];
  for await (const event of stream) {
    seen.push(event);
    if (seen.length >= count) break;
  }
  return seen;
}

/**
 * Runs measured turns against the real session handler and kernel
 * in-process. Events are live-tail, so each turn drains exactly its two
 * events (accepted, completed) by cursor instead of draining to end.
 */
export async function runRealSurfaceBench(
  options: BenchOptions,
): Promise<BenchResult> {
  const kernel = createKernelProcess({ runTurn: async () => {} });
  const surface = createSessionHandler({
    backend: createLocalBackend(),
    kernel,
    createSessionId: () => "bench",
  });
  const clientIdleBytes = readRssBytes(process.pid);
  let clientPeakBytes = clientIdleBytes;
  let firstFrameMs = 0;
  let eventsReceived = 0;
  let okTurns = 0;
  const startNs = process.hrtime.bigint();
  try {
    const handshake = surface.handshake({
      protocolVersion: "1.0.0",
      approve: "none",
      policyCeiling: "read-only",
    });
    if (!handshake.accepted) {
      throw new Error(
        `surface "real" handshake rejected: ${handshake.code} ${handshake.message}`,
      );
    }
    const created = await surface.dispatch({
      jsonrpc: "2.0",
      method: "session.create",
      params: { sessionId: "bench" },
      id: 0,
    });
    if (created.error !== undefined) {
      throw new Error(
        `bench session create failed: ${created.error.code} ${created.error.message}`,
      );
    }
    eventsReceived += (await takeEvents(surface.eventsFrom(0), 1)).length;
    let cursor = 1;
    for (let index = 0; index < options.turns; index += 1) {
      // eslint-disable-next-line no-await-in-loop -- bench turns are sequential by definition
      const response = await surface.dispatch({
        jsonrpc: "2.0",
        method: "turn.submit",
        id: index + 1,
        params: { sessionId: "bench", text: `bench turn ${index + 1}` },
      });
      if (response.error !== undefined) {
        throw new Error(
          `turn ${index + 1} failed: ${response.error.code} ${response.error.message}`,
        );
      }
      // eslint-disable-next-line no-await-in-loop -- bench turns are sequential by definition
      const turnEvents = await takeEvents(surface.eventsFrom(cursor), 2);
      eventsReceived += turnEvents.length;
      cursor = turnEvents.at(-1)?.seq ?? cursor;
      okTurns += 1;
      if (index === 0) {
        firstFrameMs = Number(process.hrtime.bigint() - startNs) / 1e6;
      }
      clientPeakBytes = Math.max(
        clientPeakBytes,
        readRssBytes(process.pid),
      );
    }
    const totalMs = Number(process.hrtime.bigint() - startNs) / 1e6;
    const renderRate = totalMs > 0 ? options.turns / (totalMs / 1000) : 0;
    const baseline = recordBaseline({
      turns: options.turns,
      firstFrameMs,
      renderRate,
      clientIdleBytes,
      clientPeakBytes,
      kernelGrowthBytes: clientPeakBytes - clientIdleBytes,
      source:
        'real session handler + kernel in-process (scripts/bench-harness --surface real); renderRate=measured dispatched turns/sec; firstFrameMs=measured first-turn ms (handshake+create+dispatch+events)',
    });
    return {
      ...baseline,
      surface: options.surface,
      totalMs,
      eventsReceived,
      okTurns,
    };
  } finally {
    await kernel.stop();
  }
}

/** Runs `options.turns` measured turns against the fake surface for the kind. */
export async function runSurfaceBench(
  options: BenchOptions,
): Promise<BenchResult> {
  if (options.surface === "real") {
    return runRealSurfaceBench(options);
  }
  const resolvedKind = options.surface === "tui" ? "cli" : options.surface;
  const surface = resolveSurface(resolvedKind);
  const clientIdleBytes = readRssBytes(process.pid);
  let clientPeakBytes = clientIdleBytes;
  let firstFrameMs = 0;
  let eventsReceived = 0;
  let okTurns = 0;
  const startNs = process.hrtime.bigint();
  const handshake = surface.handshake({
    protocolVersion: "1.0.0",
    approve: "none",
    policyCeiling: "read-only",
  });
  if (!handshake.accepted) {
    throw new Error(
      `surface "${options.surface}" handshake rejected: ${handshake.code} ${handshake.message}`,
    );
  }
  for (let index = 0; index < options.turns; index += 1) {
    // eslint-disable-next-line no-await-in-loop -- bench turns are sequential by definition; parallel dispatch would not measure a turn stream
    const events = await dispatchTurn(surface, index);
    eventsReceived += events;
    okTurns += 1;
    if (index === 0) {
      firstFrameMs = Number(process.hrtime.bigint() - startNs) / 1e6;
    }
    clientPeakBytes = Math.max(
      clientPeakBytes,
      readRssBytes(process.pid),
    );
  }
  const totalMs = Number(process.hrtime.bigint() - startNs) / 1e6;
  const renderRate = totalMs > 0 ? options.turns / (totalMs / 1000) : 0;
  const baseline = recordBaseline({
    turns: options.turns,
    firstFrameMs,
    renderRate,
    clientIdleBytes,
    clientPeakBytes,
    kernelGrowthBytes: clientPeakBytes - clientIdleBytes,
    source: `evals/surface-harness fake surface (resolved "${resolvedKind}", requested "${options.surface}"); renderRate=measured dispatched turns/sec; firstFrameMs=measured first-turn ms (handshake+dispatch+events)`,
  });
  return {
    ...baseline,
    surface: options.surface,
    totalMs,
    eventsReceived,
    okTurns,
  };
}

async function main(argv: readonly string[]): Promise<number> {
  const args = parseBenchArgs(argv);
  if (args.kind === "help") {
    console.log(USAGE);
    return 0;
  }
  if (args.kind === "error") {
    console.error(`error: ${args.message}`);
    console.error(USAGE);
    return 1;
  }
  let result: BenchResult;
  try {
    result = await runSurfaceBench(args.options);
  } catch (error) {
    console.error(
      `error: ${error instanceof Error ? error.message : String(error)}`,
    );
    return 1;
  }
  const json = JSON.stringify(result, null, 2);
  if (args.options.jsonPath !== undefined) {
    try {
      mkdirSync(dirname(args.options.jsonPath), { recursive: true });
      writeFileSync(args.options.jsonPath, `${json}\n`, "utf8");
    } catch (error) {
      console.error(
        `error: cannot write metrics file ${args.options.jsonPath}: ${error instanceof Error ? error.message : String(error)}`,
      );
      return 1;
    }
  }
  console.log(json);
  return 0;
}

if (import.meta.main) {
  process.exitCode = await main(process.argv.slice(2));
}
