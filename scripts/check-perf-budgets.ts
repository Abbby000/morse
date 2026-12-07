import { readFileSync } from "node:fs";

export type PerfBudgets = {
  readonly clientIdleBytes: number;
  readonly clientPeakBytes: number;
  readonly renderRate: number;
};

export type PerfBudgetInput = {
  readonly clientIdleBytes: number;
  readonly clientPeakBytes: number;
  readonly renderRate: number;
};

export type PerfBudgetResult = {
  readonly ok: boolean;
  readonly failures: readonly string[];
};

/** Budgets come from the B-08 harness numbers. Measured values replace placeholders only with a decision record. */
export const DEFAULT_BUDGETS: PerfBudgets = {
  clientIdleBytes: 70 * 1024 * 1024,
  clientPeakBytes: 110 * 1024 * 1024,
  renderRate: 30,
};

export function checkPerfBudgets(
  input: PerfBudgetInput,
  budgets: PerfBudgets,
): PerfBudgetResult {
  const failures: string[] = [];
  if (input.clientIdleBytes > budgets.clientIdleBytes) {
    failures.push(
      `client-idle-rss ${input.clientIdleBytes} exceeds budget ${budgets.clientIdleBytes}`,
    );
  }
  if (input.clientPeakBytes > budgets.clientPeakBytes) {
    failures.push(
      `client-peak-rss ${input.clientPeakBytes} exceeds budget ${budgets.clientPeakBytes}`,
    );
  }
  if (input.renderRate > budgets.renderRate) {
    failures.push(
      `render-rate ${input.renderRate} exceeds budget ${budgets.renderRate}`,
    );
  }
  return { ok: failures.length === 0, failures };
}

type MetricName = "client-idle-rss" | "client-peak-rss" | "render-rate";
type MetricField = keyof PerfBudgetInput;

const METRICS: readonly {
  readonly name: MetricName;
  readonly field: MetricField;
}[] = [
  { name: "client-idle-rss", field: "clientIdleBytes" },
  { name: "client-peak-rss", field: "clientPeakBytes" },
  { name: "render-rate", field: "renderRate" },
];

const USAGE = [
  "Usage: bun scripts/check-perf-budgets.ts --metrics <path> [--metric <name>[,<name>...]]",
  "Metrics: client-idle-rss, client-peak-rss, render-rate",
  "The metrics JSON maps clientIdleBytes, clientPeakBytes, and renderRate to measured numbers.",
].join("\n");

type CliArgs =
  | { readonly kind: "help" }
  | { readonly kind: "error"; readonly message: string }
  | {
      readonly kind: "run";
      readonly metricsPath: string;
      readonly selected: ReadonlySet<MetricName>;
    };

function isMetricName(value: string): value is MetricName {
  return METRICS.some((metric) => metric.name === value);
}

function flagOf(arg: string): "--metrics" | "--metric" | undefined {
  if (arg === "--metrics" || arg.startsWith("--metrics=")) {
    return "--metrics";
  }
  if (arg === "--metric" || arg.startsWith("--metric=")) {
    return "--metric";
  }
  return undefined;
}

function flagValue(
  arg: string,
  flag: "--metrics" | "--metric",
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
  return value === undefined || value === ""
    ? { error: `${flag} requires a value` }
    : { value, consumedNext: true };
}

function addMetricNames(
  value: string,
  selected: Set<MetricName>,
): { readonly error: string } | undefined {
  for (const part of value.split(",").map((name) => name.trim())) {
    if (!isMetricName(part)) {
      return { error: `unknown metric: ${part}` };
    }
    selected.add(part);
  }
  return undefined;
}

function parseCliArgs(argv: readonly string[]): CliArgs {
  let metricsPath: string | undefined;
  const selected = new Set<MetricName>();
  let metricFlagSeen = false;
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index] ?? "";
    if (arg === "--help" || arg === "-h") {
      return { kind: "help" };
    }
    const flag = flagOf(arg);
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
    if (flag === "--metrics") {
      metricsPath = taken.value;
    } else {
      metricFlagSeen = true;
      const rejected = addMetricNames(taken.value, selected);
      if (rejected !== undefined) {
        return { kind: "error", message: rejected.error };
      }
    }
  }
  if (metricsPath === undefined) {
    return {
      kind: "error",
      message:
        "--metrics <path> is required. Provide a measured metrics JSON file.",
    };
  }
  if (!metricFlagSeen) {
    for (const metric of METRICS) {
      selected.add(metric.name);
    }
  }
  return { kind: "run", metricsPath, selected };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseMetrics(
  text: string,
  selected: ReadonlySet<MetricName>,
): { readonly input: PerfBudgetInput } | { readonly error: string } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch (error) {
    return {
      error: `metrics file is not valid JSON: ${error instanceof Error ? error.message : String(error)}`,
    };
  }
  if (!isRecord(parsed)) {
    return { error: "metrics file must contain a JSON object" };
  }
  const record: Record<string, unknown> = parsed;
  const values: Record<MetricField, number> = {
    clientIdleBytes: 0,
    clientPeakBytes: 0,
    renderRate: 0,
  };
  for (const metric of METRICS) {
    const raw = record[metric.field] ?? record[metric.name];
    if (raw === undefined) {
      if (selected.has(metric.name)) {
        return { error: `metrics file is missing ${metric.field}` };
      }
      continue;
    }
    if (typeof raw !== "number" || !Number.isFinite(raw)) {
      return {
        error: `metrics file field ${metric.field} must be a finite number`,
      };
    }
    values[metric.field] = raw;
  }
  return { input: values };
}

function budgetsFor(selected: ReadonlySet<MetricName>): PerfBudgets {
  return {
    clientIdleBytes: selected.has("client-idle-rss")
      ? DEFAULT_BUDGETS.clientIdleBytes
      : Number.POSITIVE_INFINITY,
    clientPeakBytes: selected.has("client-peak-rss")
      ? DEFAULT_BUDGETS.clientPeakBytes
      : Number.POSITIVE_INFINITY,
    renderRate: selected.has("render-rate")
      ? DEFAULT_BUDGETS.renderRate
      : Number.POSITIVE_INFINITY,
  };
}

function main(argv: readonly string[]): number {
  const args = parseCliArgs(argv);
  if (args.kind === "help") {
    console.log(USAGE);
    return 0;
  }
  if (args.kind === "error") {
    console.error(`error: ${args.message}`);
    console.error(USAGE);
    return 1;
  }
  let text: string;
  try {
    text = readFileSync(args.metricsPath, "utf8");
  } catch (error) {
    console.error(
      `error: cannot read metrics file ${args.metricsPath}: ${error instanceof Error ? error.message : String(error)}`,
    );
    return 1;
  }
  const parsed = parseMetrics(text, args.selected);
  if ("error" in parsed) {
    console.error(`error: ${parsed.error}`);
    return 1;
  }
  const result = checkPerfBudgets(parsed.input, budgetsFor(args.selected));
  if (!result.ok) {
    for (const failure of result.failures) {
      console.error(failure);
    }
    return 1;
  }
  return 0;
}

if (import.meta.main) {
  process.exitCode = main(process.argv.slice(2));
}
