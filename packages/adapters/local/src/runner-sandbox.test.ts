import { expect, test } from "bun:test";
import { OPEN_POLICY } from "@morse/core/sandbox";
import { spawnCommandRunner } from "./runner";

const shell = "git-bash" as const;

test("a network grant blocks curl when the policy disables network", async () => {
  const policy = { ...OPEN_POLICY, allowNetwork: false };
  const result = await spawnCommandRunner().run("curl https://example.test", {
    shell,
    cwd: process.cwd(),
    policy,
  });
  expect(result).toMatchObject({ ok: false });
  if (!result.ok && "error" in result)
    expect(result.error).toContain("network access");
});

test("a path grant blocks a command that writes outside the root", async () => {
  const policy = { ...OPEN_POLICY, allowedRoots: [process.cwd()] };
  const result = await spawnCommandRunner().run("echo hi > ../outside.txt", {
    shell,
    cwd: process.cwd(),
    policy,
  });
  expect(result).toMatchObject({ ok: false });
  if (!result.ok && "error" in result)
    expect(result.error).toContain("outside sandbox");
});

test("an output limit truncates a real command", async () => {
  const policy = { ...OPEN_POLICY, maxOutputBytes: 8 };
  const result = await spawnCommandRunner().run("echo 1234567890", {
    shell,
    cwd: process.cwd(),
    policy,
  });
  expect(result.ok).toBe(true);
  if (result.ok) expect(result.output).toContain("truncated at 8 bytes");
});

test("a time limit stops a sleeping command", async () => {
  const policy = { ...OPEN_POLICY, maxCommandMs: 50 };
  const result = await spawnCommandRunner().run("sleep 5", {
    shell,
    cwd: process.cwd(),
    policy,
  });
  expect(result).toMatchObject({ ok: false });
  if (!result.ok && "error" in result)
    expect(result.error).toContain("timed out");
});
