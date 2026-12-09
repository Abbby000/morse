import { expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  checkPerfBudgets,
  DEFAULT_BUDGETS,
  type PerfBudgets,
} from "./check-perf-budgets";

const budgets: PerfBudgets = DEFAULT_BUDGETS;

test("a fixture above 110 MB peak fails the budget check", () => {
  const result = checkPerfBudgets(
    {
      clientIdleBytes: 70 * 1024 * 1024,
      clientPeakBytes: 120 * 1024 * 1024,
      renderRate: 30,
    },
    budgets,
  );
  expect(result.ok).toBe(false);
});

test("a fixture within budget passes", () => {
  const result = checkPerfBudgets(
    {
      clientIdleBytes: 70 * 1024 * 1024,
      clientPeakBytes: 100 * 1024 * 1024,
      renderRate: 30,
    },
    budgets,
  );
  expect(result.ok).toBe(true);
});

function runCli(args: readonly string[]) {
  const script = join(import.meta.dir, "check-perf-budgets.ts");
  const result = spawnSync(process.execPath, [script, ...args], {
    encoding: "utf8",
  });
  return {
    status: result.status,
    output: `${result.stdout}${result.stderr}`,
  };
}

function withMetricsFile(
  metrics: Record<string, unknown>,
  run: (metricsPath: string) => void,
) {
  const dir = mkdtempSync(join(tmpdir(), "perf-budgets-"));
  try {
    const metricsPath = join(dir, "metrics.json");
    writeFileSync(metricsPath, JSON.stringify(metrics));
    run(metricsPath);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const overBudget = {
  clientIdleBytes: 70 * 1024 * 1024,
  clientPeakBytes: 120 * 1024 * 1024,
  renderRate: 30,
};

const withinBudget = {
  clientIdleBytes: 70 * 1024 * 1024,
  clientPeakBytes: 100 * 1024 * 1024,
  renderRate: 30,
};

test("CLI exits 1 and names client-peak-rss when the metrics file is over budget", () => {
  withMetricsFile(overBudget, (metricsPath) => {
    const result = runCli(["--metrics", metricsPath]);
    expect(result.status).toBe(1);
    expect(result.output).toContain("client-peak-rss");
  });
});

test("CLI exits 0 when the metrics file is within budget", () => {
  withMetricsFile(withinBudget, (metricsPath) => {
    const result = runCli(["--metrics", metricsPath]);
    expect(result.status).toBe(0);
  });
});

test("CLI exits nonzero for an unknown --metric name", () => {
  withMetricsFile(withinBudget, (metricsPath) => {
    const result = runCli(["--metrics", metricsPath, "--metric", "bogus"]);
    expect(result.status).not.toBe(0);
    expect(result.output).toContain("bogus");
  });
});

test("CLI exits nonzero when no metrics input is given", () => {
  const result = runCli([]);
  expect(result.status).not.toBe(0);
  expect(result.output).toContain("--metrics");
});

test("CLI --metric filtering only checks the named metrics", () => {
  withMetricsFile(overBudget, (metricsPath) => {
    const result = runCli([
      "--metrics",
      metricsPath,
      "--metric",
      "client-idle-rss",
    ]);
    expect(result.status).toBe(0);
  });
});

test("CLI accepts the committed B-08 baseline metrics file", () => {
  const result = runCli([
    "--metrics",
    join(import.meta.dir, "fixtures", "perf-metrics.json"),
    "--metric",
    "client-idle-rss,client-peak-rss,render-rate",
  ]);
  expect(result.status).toBe(0);
});
