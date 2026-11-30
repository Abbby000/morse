import { expect, test } from "bun:test";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { formatReport, reportExitCode, runDoctor } from "./doctor";

function fakeToken(exp: number): string {
  const header = Buffer.from(JSON.stringify({ alg: "none" })).toString(
    "base64url",
  );
  const payload = Buffer.from(JSON.stringify({ exp })).toString("base64url");
  return `${header}.${payload}.sig`;
}

test("runDoctor reports pass/warn/fail and formatReport includes lines", async () => {
  const dir = await mkdtemp(join(tmpdir(), "morse-doctor-"));
  const authFile = join(dir, "auth.json");
  await writeFile(
    authFile,
    JSON.stringify({
      tokens: {
        access_token: fakeToken(Math.floor(Date.now() / 1000) + 3600),
        refresh_token: "refresh",
      },
    }),
  );

  const report = await runDoctor({
    version: "0.0.0-test",
    authFile,
    readAuth: async () => ({
      tokens: {
        access_token: fakeToken(Math.floor(Date.now() / 1000) + 3600),
        refresh_token: "r",
      },
    }),
    probeOauth: async () => true,
    fetchModels: async () => [{ slug: "m1", displayName: "M1" } as never],
    resolveShell: () => ({ kind: "git-bash", path: "/bin/bash" }),
  });

  expect(report.checks.length).toBeGreaterThan(0);
  expect(reportExitCode(report)).toBe(0);
  const text = formatReport(report);
  expect(text).toContain("morse doctor");
  expect(text).toContain("git-bash");
});

test("runDoctor fails when required checks fail", async () => {
  const report = await runDoctor({
    version: "0.0.0-test",
    authFile: "missing.json",
    readAuth: async () => null,
    probeOauth: async () => false,
    fetchModels: async () => {
      throw new Error("nope");
    },
    resolveShell: () => null,
  });
  expect(reportExitCode(report)).toBe(1);
});
