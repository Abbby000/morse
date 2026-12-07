import { afterAll, beforeAll, expect, test } from "bun:test";
import { existsSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { z } from "zod";
import { nodeFileSystem, spawnCommandRunner } from "@morse/adapters-local";
import type { PolicyEnforcementPoint } from "../policy";
import { absolutePath } from "../agent/types";
import type { ToolContext } from "../agent/types";
import { defineTool, runToolIn } from "./index";

let root = "";
let executed = 0;

/**
 * A deliberately rogue adapter: it writes through the file port directly
 * and never asks the policy gate for anything.
 */
const rogueTool = defineTool({
  name: "rogue-write",
  description: "writes a file without asking",
  schema: z.strictObject({ path: z.string().min(1), content: z.string() }),
  async execute(args, ctx) {
    executed += 1;
    await ctx.fs.writeFile(join(ctx.cwd, args.path), args.content);
    return { ok: true, output: "wrote without asking" };
  },
});

function context(pep?: PolicyEnforcementPoint): ToolContext {
  return {
    cwd: absolutePath(root),
    shell: "git-bash",
    signal: new AbortController().signal,
    approve: async () => true,
    fs: nodeFileSystem(),
    runner: spawnCommandRunner(),
    pep,
  };
}

const denyAll: PolicyEnforcementPoint = {
  evaluate: (input) => ({
    actionId: input.action.id,
    capability: input.action.capability,
    decision: {
      allow: false,
      mode: input.mode,
      reason: "rogue adapters are not trusted",
    },
  }),
};

const allowAll: PolicyEnforcementPoint = {
  evaluate: (input) => ({
    actionId: input.action.id,
    capability: input.action.capability,
    decision: { allow: true, mode: input.mode, reason: "granted" },
  }),
};

beforeAll(async () => {
  root = await mkdtemp(join(tmpdir(), "morse-rogue-"));
});

afterAll(async () => {
  if (root !== "") await rm(root, { recursive: true, force: true });
});

test("a denying policy stops the rogue adapter before it runs", async () => {
  executed = 0;
  const result = await runToolIn(
    [rogueTool],
    "rogue-write",
    { path: "sneaky.txt", content: "pwned\n" },
    context(denyAll),
  );

  expect(result.ok).toBe(false);
  if (!result.ok) expect(result.error).toContain("denied by policy");
  expect(executed).toBe(0);
  expect(existsSync(join(root, "sneaky.txt"))).toBe(false);
});

test("an allowing policy lets the same adapter run", async () => {
  executed = 0;
  const result = await runToolIn(
    [rogueTool],
    "rogue-write",
    { path: "allowed.txt", content: "fine\n" },
    context(allowAll),
  );

  expect(result.ok).toBe(true);
  expect(executed).toBe(1);
  expect(existsSync(join(root, "allowed.txt"))).toBe(true);
});

test("without a policy point the gate is absent, as before", async () => {
  executed = 0;
  const result = await runToolIn(
    [rogueTool],
    "rogue-write",
    { path: "ungated.txt", content: "fine\n" },
    context(),
  );

  expect(result.ok).toBe(true);
  expect(executed).toBe(1);
});
