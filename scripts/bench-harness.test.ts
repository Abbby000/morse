import { describe, expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { join } from "node:path";
import {
  parseBenchArgs,
  parseProcStatusRss,
  readRssBytes,
  recordBaseline,
  runSurfaceBench,
} from "./bench-harness";

describe("benchmark harness", () => {
  test("parses VmRSS from a Linux proc status string", () => {
    const status = "Name:\tnode\nVmRSS:\t  71234 kB\nThreads:\t4\n";
    expect(parseProcStatusRss(status)).toBe(71234 * 1024);
  });

  test("returns null for a status string without VmRSS", () => {
    expect(parseProcStatusRss("Name:\tnode\n")).toBeNull();
  });

  test("reads a positive RSS for the current process", () => {
    expect(readRssBytes(process.pid)).toBeGreaterThan(0);
  });

  test("records a baseline with the required fields", () => {
    const record = recordBaseline({
      turns: 200,
      firstFrameMs: 12,
      renderRate: 30,
      clientIdleBytes: 70 * 1024 * 1024,
      clientPeakBytes: 110 * 1024 * 1024,
      kernelGrowthBytes: 0,
      source: "test",
    });
    expect(record.turns).toBe(200);
    expect(record.firstFrameMs).toBe(12);
    expect(record.renderRate).toBe(30);
    expect(record.source).toBe("test");
    expect(record.recordedAt).toBeTruthy();
  });

  test("parses --surface/--turns/--json with cli/200 defaults", () => {
    expect(parseBenchArgs([])).toEqual({
      kind: "run",
      options: { surface: "cli", turns: 200 },
    });
    expect(
      parseBenchArgs(["--json", "--turns", "2", "--surface", "cli"]),
    ).toEqual({
      kind: "run",
      options: { surface: "cli", turns: 2 },
    });
    expect(
      parseBenchArgs(["--surface=tui", "--turns=3", "--json=out.json"]),
    ).toEqual({
      kind: "run",
      options: { surface: "tui", turns: 3, jsonPath: "out.json" },
    });
    expect(parseBenchArgs(["--json", "out.json"])).toEqual({
      kind: "run",
      options: { surface: "cli", turns: 200, jsonPath: "out.json" },
    });
  });

  test("rejects unknown arguments and invalid --turns", () => {
    expect(parseBenchArgs(["--bogus"]).kind).toBe("error");
    expect(parseBenchArgs(["--turns", "0"]).kind).toBe("error");
    expect(parseBenchArgs(["--turns", "two"]).kind).toBe("error");
    expect(parseBenchArgs(["--surface"]).kind).toBe("error");
  });

  test("measures real fake-surface turns instead of zeroed constants", async () => {
    const result = await runSurfaceBench({ surface: "cli", turns: 2 });
    expect(result.turns).toBe(2);
    expect(result.okTurns).toBe(2);
    expect(result.eventsReceived).toBeGreaterThan(0);
    expect(result.totalMs).toBeGreaterThan(0);
    expect(result.firstFrameMs).toBeGreaterThan(0);
    expect(result.renderRate).toBeGreaterThan(0);
    expect(result.clientIdleBytes).toBeGreaterThan(0);
    expect(result.clientPeakBytes).toBeGreaterThanOrEqual(
      result.clientIdleBytes,
    );
    expect(result.kernelGrowthBytes).toBe(
      result.clientPeakBytes - result.clientIdleBytes,
    );
    expect(result.source).toContain("surface-harness");
  });

  test("measures real handler turns on the real surface", async () => {
    const result = await runSurfaceBench({ surface: "real", turns: 3 });
    expect(result.turns).toBe(3);
    expect(result.okTurns).toBe(3);
    // session.created + two events per turn (accepted, completed).
    expect(result.eventsReceived).toBe(7);
    expect(result.renderRate).toBeGreaterThan(0);
    expect(result.source).toContain("real session handler");
  });

  test("rejects surfaces the fake harness has not implemented", async () => {
    await expect(
      runSurfaceBench({ surface: "web", turns: 1 }),
    ).rejects.toThrow(/not implemented/);
    await expect(
      runSurfaceBench({ surface: "carrier-pigeon", turns: 1 }),
    ).rejects.toThrow(/unknown surface/);
  });

  test("CLI --json --turns 2 --surface cli emits check-perf-budgets JSON shape", () => {
    const script = join(import.meta.dir, "bench-harness.ts");
    const run = spawnSync(
      process.execPath,
      [script, "--json", "--turns", "2", "--surface", "cli"],
      { encoding: "utf8" },
    );
    expect(run.status).toBe(0);
    const parsed = JSON.parse(run.stdout) as Record<string, unknown>;
    expect(parsed["turns"]).toBe(2);
    expect(parsed["surface"]).toBe("cli");
    for (const field of [
      "clientIdleBytes",
      "clientPeakBytes",
      "renderRate",
      "firstFrameMs",
      "totalMs",
    ]) {
      expect(typeof parsed[field]).toBe("number");
      expect(parsed[field] as number).toBeGreaterThan(0);
    }
  });

  test("CLI exits nonzero for an unknown argument", () => {
    const script = join(import.meta.dir, "bench-harness.ts");
    const run = spawnSync(process.execPath, [script, "--bogus"], {
      encoding: "utf8",
    });
    expect(run.status).not.toBe(0);
    expect(`${run.stdout}${run.stderr}`).toContain("--bogus");
  });
});
