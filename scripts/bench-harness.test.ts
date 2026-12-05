import { describe, expect, test } from "bun:test";
import {
  parseProcStatusRss,
  readRssBytes,
  recordBaseline,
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
});
