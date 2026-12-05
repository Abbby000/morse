import { afterAll, beforeAll, expect, test } from "bun:test";
import { existsSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { OPEN_POLICY } from "@morse/core/sandbox";
import { resolveShell } from "./platform";
import { spawnCommandRunner } from "./runner";

const SHELL = resolveShell();

let root = "";

beforeAll(async () => {
  root = await mkdtemp(join(tmpdir(), "morse-runner-"));
});

afterAll(async () => {
  if (root !== "") await rm(root, { recursive: true, force: true });
});

const sleep = SHELL === "git-bash" ? "sleep 30" : "Start-Sleep -Seconds 30";

test("a runner timeout stops a long-running command", async () => {
  const result = await spawnCommandRunner(undefined, { timeoutMs: 200 }).run(
    sleep,
    { shell: SHELL, cwd: root },
  );

  expect(result.ok).toBe(false);
  if (!result.ok && "error" in result)
    expect(result.error).toContain("timed out");
});

test("a policy time limit still wins over the runner default", async () => {
  const policy = { ...OPEN_POLICY, maxCommandMs: 50 };
  const result = await spawnCommandRunner(policy, { timeoutMs: 30_000 }).run(
    sleep,
    { shell: SHELL, cwd: root, policy },
  );

  expect(result.ok).toBe(false);
  if (!result.ok && "error" in result)
    expect(result.error).toContain("timed out after 50 ms");
});

test("output past the cap is truncated and marked", async () => {
  const command =
    SHELL === "git-bash"
      ? `node -e 'for(let i=0;i<5000;i++)console.log("line",i)'`
      : `node -e "for(let i=0;i<5000;i++)console.log('line',i)"`;
  const result = await spawnCommandRunner(undefined, {
    maxOutputBytes: 4096,
  }).run(command, { shell: SHELL, cwd: root });

  expect(result.ok).toBe(true);
  if (result.ok) {
    expect(result.output).toContain("truncated");
    expect(result.output.length).toBeLessThan(20000);
  }
});

test("timing out kills the whole tree, leaving no orphan behind", async () => {
  const marker = join(root, "orphan-marker.txt");
  const command =
    SHELL === "git-bash"
      ? `(sleep 1; echo orphan > orphan-marker.txt) & sleep 30`
      : `Start-Job -ScriptBlock { Start-Sleep -Seconds 1; 'orphan' | Out-File orphan-marker.txt } | Out-Null; Start-Sleep -Seconds 30`;
  const result = await spawnCommandRunner(undefined, { timeoutMs: 300 }).run(
    command,
    { shell: SHELL, cwd: root },
  );

  expect(result.ok).toBe(false);
  // Give a surviving grandchild ample time to write the marker.
  await Bun.sleep(1800);
  expect(existsSync(marker)).toBe(false);
});
