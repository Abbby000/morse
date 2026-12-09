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

test("formatReport never prints token or account values from the auth file", async () => {
  const now = 1_800_000_000_000;
  const accessPayload = Buffer.from(
    JSON.stringify({ exp: now / 1000 + 3600, sub: "fixture-subject-secret" }),
  ).toString("base64url");
  const accessToken = `fixture-access-header.${accessPayload}.fixture-access-signature-secret`;
  const secrets = [
    accessToken,
    accessPayload,
    "fixture-access-header",
    "fixture-access-signature-secret",
    "fixture-subject-secret",
    "fixture-refresh-token-secret",
    "fixture-id-token-secret",
    "fixture-account-secret",
    "fixture-api-key-secret",
  ];
  const dir = await mkdtemp(join(tmpdir(), "morse-doctor-"));
  const authFile = join(dir, "auth.json");
  await writeFile(
    authFile,
    JSON.stringify({
      OPENAI_API_KEY: "fixture-api-key-secret",
      tokens: {
        id_token: "fixture-id-token-secret",
        access_token: accessToken,
        refresh_token: "fixture-refresh-token-secret",
        account_id: "fixture-account-secret",
      },
    }),
  );

  const report = await runDoctor({
    version: "0.0.0-test",
    authFile,
    now,
    probeOauth: async () => true,
    fetchModels: async () => [{ slug: "m1", displayName: "M1" } as never],
    resolveShell: () => ({ kind: "git-bash", path: "/bin/bash" }),
  });

  expect(report.checks.find((check) => check.name === "token")?.status).toBe(
    "pass",
  );
  expect(reportExitCode(report)).toBe(0);
  const text = formatReport(report);
  const serialized = JSON.stringify(report);
  for (const secret of secrets) {
    expect(text).not.toContain(secret);
    expect(serialized).not.toContain(secret);
  }
});

test("runDoctor exits 1 when the auth file is missing", async () => {
  const report = await runDoctor({
    version: "0.0.0-test",
    authFile: "missing.json",
    readAuth: async () => null,
    probeOauth: async () => true,
    fetchModels: async () => [{ slug: "m1", displayName: "M1" } as never],
    resolveShell: () => ({ kind: "git-bash", path: "/bin/bash" }),
  });

  const statusOf = (name: string) =>
    report.checks.find((check) => check.name === name)?.status;
  expect(statusOf("auth file")).toBe("fail");
  expect(statusOf("token")).toBe("fail");
  expect(statusOf("refresh")).toBe("fail");
  expect(statusOf("models")).toBe("pass");
  expect(statusOf("shell")).toBe("pass");
  expect(reportExitCode(report)).toBe(1);
  expect(formatReport(report)).toContain("not ready:");
});

test("runDoctor exits 1 when the model catalog cannot be reached", async () => {
  const now = 1_800_000_000_000;
  const report = await runDoctor({
    version: "0.0.0-test",
    authFile: "auth.json",
    now,
    readAuth: async () => ({
      tokens: {
        access_token: fakeToken(now / 1000 + 3600),
        refresh_token: "fixture-refresh-token",
      },
    }),
    probeOauth: async () => true,
    fetchModels: async () => {
      throw new Error("catalog unreachable fixture");
    },
    resolveShell: () => ({ kind: "git-bash", path: "/bin/bash" }),
  });

  const models = report.checks.find((check) => check.name === "models");
  expect(models?.status).toBe("fail");
  expect(models?.detail).toContain("catalog unreachable fixture");
  expect(
    report.checks.find((check) => check.name === "auth file")?.status,
  ).toBe("pass");
  expect(report.checks.find((check) => check.name === "token")?.status).toBe(
    "pass",
  );
  expect(reportExitCode(report)).toBe(1);
  expect(formatReport(report)).toContain("not ready:");
});
