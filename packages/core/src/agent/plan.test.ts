import { expect, test } from "bun:test";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { z } from "zod";
import { nodeFileSystem, spawnCommandRunner } from "@morse/adapters-local";
import type { AccountId, ModelInfo } from "@morse/core";
import { scriptedProvider } from "../providers/scripted";
import { createAgent } from "./agent";
import { MorseError } from "./errors";
import { validatePlan } from "./plan";
import { defineTool } from "../tools/index";

const TOOLS = ["read", "edit", "write", "search", "list", "bash"] as const;

test("a plan with known tools and met preconditions validates", () => {
  const result = validatePlan(
    {
      goal: "fix the parser",
      steps: [
        { tool: "read" },
        { tool: "edit", requires: ["read"] },
        { tool: "bash", requires: ["edit"] },
      ],
    },
    TOOLS,
  );
  expect(result.ok).toBe(true);
  if (result.ok) expect(result.plan.steps).toHaveLength(3);
});

test("a plan step with an unknown tool is rejected", () => {
  const result = validatePlan(
    { goal: "g", steps: [{ tool: "read" }, { tool: "teleport" }] },
    TOOLS,
  );
  expect(result.ok).toBe(false);
  if (!result.ok) {
    expect(result.rejection.stepIndex).toBe(1);
    expect(result.rejection.tool).toBe("teleport");
    expect(result.rejection.reason).toContain("unknown tool");
  }
});

test("a step whose precondition never ran is rejected", () => {
  const result = validatePlan(
    { goal: "g", steps: [{ tool: "edit", requires: ["read"] }] },
    TOOLS,
  );
  expect(result.ok).toBe(false);
  if (!result.ok) {
    expect(result.rejection.stepIndex).toBe(0);
    expect(result.rejection.reason).toContain("read");
  }
});

test("a step cannot require itself or a later step", () => {
  const result = validatePlan(
    {
      goal: "g",
      steps: [{ tool: "read", requires: ["bash"] }, { tool: "bash" }],
    },
    TOOLS,
  );
  expect(result.ok).toBe(false);
});

test("a malformed plan shape is rejected, not thrown", () => {
  for (const bad of [null, 42, "nope", { goal: "g" }, { steps: [] }]) {
    const result = validatePlan(bad, TOOLS);
    expect(result.ok).toBe(false);
  }
});

const MODEL: ModelInfo = {
  slug: "plan-test",
  displayName: "Plan test",
  contextWindow: 128000,
  autoCompactTokenLimit: null,
  baseInstructions: "",
  reasoningLevels: [],
  priority: 1,
  supportedInApi: true,
};

test("the agent rejects a bad plan before any tool call", async () => {
  const workspace = await mkdtemp(join(tmpdir(), "morse-plan-"));
  let executions = 0;
  const probe = defineTool({
    name: "probe",
    description: "counts executions",
    schema: z.object({}),
    async execute() {
      executions += 1;
      return { ok: true, output: "ran" };
    },
  });
  const agent = createAgent({
    cwd: workspace,
    deps: {
      model: scriptedProvider([{ text: "done" }]),
      credentials: {
        access: async () => ({
          bearer: "b",
          account: "acct" as AccountId,
        }),
        invalidate: async () => {},
      },
      models: { list: async () => [MODEL] },
      fs: nodeFileSystem(),
      shell: spawnCommandRunner(),
      shellKind: "git-bash",
      approval: { approve: async () => false },
      tools: [probe],
      instructions: () => "test",
    },
  });

  let caught: unknown;
  try {
    await agent.run("go", {
      plan: { goal: "g", steps: [{ tool: "probe", requires: ["read"] }] },
    });
  } catch (error) {
    caught = error;
  }

  expect(caught).toBeInstanceOf(MorseError);
  expect((caught as MorseError).message).toContain("plan rejected");
  expect(executions).toBe(0);
});

test("a valid plan lets the run proceed", async () => {
  const workspace = await mkdtemp(join(tmpdir(), "morse-plan-ok-"));
  const probe = defineTool({
    name: "probe",
    description: "advertised tool",
    schema: z.object({}),
    async execute() {
      return { ok: true, output: "ran" };
    },
  });
  const agent = createAgent({
    cwd: workspace,
    deps: {
      model: scriptedProvider([{ text: "done" }]),
      credentials: {
        access: async () => ({
          bearer: "b",
          account: "acct" as AccountId,
        }),
        invalidate: async () => {},
      },
      models: { list: async () => [MODEL] },
      fs: nodeFileSystem(),
      shell: spawnCommandRunner(),
      shellKind: "git-bash",
      approval: { approve: async () => false },
      tools: [probe],
      instructions: () => "test",
    },
  });

  const result = await agent.run("go", {
    plan: { goal: "g", steps: [{ tool: "probe" }] },
  });
  expect(result.stopReason).toBe("end_turn");
});
