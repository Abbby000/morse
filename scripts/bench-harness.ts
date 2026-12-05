/**
 * Benchmark harness building block. The memory source is /proc/<pid>/status on
 * Linux. On Windows there is no procfs, so the harness uses the current
 * process RSS and records that choice in the baseline. Do not optimize before
 * a baseline is recorded.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";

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

if (import.meta.main) {
  const baseline = recordBaseline({
    turns: 200,
    firstFrameMs: 0,
    renderRate: 0,
    clientIdleBytes: readRssBytes(process.pid),
    clientPeakBytes: readRssBytes(process.pid),
    kernelGrowthBytes: 0,
    source: "self-check",
  });
  console.log(JSON.stringify(baseline, null, 2));
}
