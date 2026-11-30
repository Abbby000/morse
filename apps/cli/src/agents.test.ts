import { expect, test } from "bun:test";
import type { Agent, HistoryItem } from "@morse/core";
import { createCoreRuntime } from "@morse/core/runtime";
import { createAgentDeps, createReloadableAgent } from "./agents";

function fakeAgent(label: string) {
  const prompts: string[] = [];
  let history: HistoryItem[] = [];
  const snapshot = () => history.map((item) => ({ ...item }));
  const agent: Agent = {
    async run(prompt) {
      prompts.push(prompt);
      history.push({ role: "user", text: prompt });
      return {
        text: label,
        stopReason: "end_turn",
        usage: { inputTokens: 0, outputTokens: 0 },
      };
    },
    reset() {
      history = [];
    },
    resume(items) {
      history = [...items];
    },
    snapshot,
    checkpoint: async () => null,
    restore: async () => true,
    listCheckpoints: async () => [],
  };
  return { agent, prompts, snapshot };
}

function historyText(items: readonly HistoryItem[]): string[] {
  return items.flatMap((item) => ("text" in item ? [item.text] : []));
}

test("a reload creates the next agent and carries the history over", async () => {
  const first = fakeAgent("first");
  const second = fakeAgent("second");
  let builds = 0;
  const reloadable = createReloadableAgent(() => {
    builds += 1;
    return builds === 1 ? first.agent : second.agent;
  });

  const firstResult = await reloadable.agent.run("one");
  reloadable.reload();
  const secondResult = await reloadable.agent.run("two");

  expect(firstResult.text).toBe("first");
  expect(secondResult.text).toBe("second");
  expect(builds).toBe(2);
  expect(first.prompts).toEqual(["one"]);
  expect(second.prompts).toEqual(["two"]);
  expect(historyText(second.snapshot())).toEqual(["one", "two"]);
});

test("a reload rebuilds the agent with the current model and effort", async () => {
  const selection = { model: "first", effort: "low" };
  const reloadable = createReloadableAgent(() => {
    const label = `${selection.model}/${selection.effort}`;
    return fakeAgent(label).agent;
  });

  expect((await reloadable.agent.run("one")).text).toBe("first/low");
  selection.model = "second";
  selection.effort = "high";
  reloadable.reload();
  expect((await reloadable.agent.run("two")).text).toBe("second/high");
});

test("deps capture core parts so a runtime reload does not retarget an agent", () => {
  const runtime = createCoreRuntime();
  const originalInstructions = runtime.instructions;
  const originalTools = runtime.tools;
  const before = createAgentDeps({ approve: async () => false }, runtime);

  runtime.tools = [];
  runtime.instructions = () => "after reload";
  const after = createAgentDeps({ approve: async () => false }, runtime);

  expect(before.tools).not.toBe(runtime.tools);
  expect(before.tools.map((tool) => tool.name)).toEqual(
    originalTools.map((tool) => tool.name),
  );
  expect(before.instructions).toBe(originalInstructions);
  expect(after.tools).toEqual([]);
  expect(after.instructions("powershell")).toBe("after reload");
});

test("deps accept host-provided tools", () => {
  const runtime = createCoreRuntime();
  const baseTool = runtime.tools[0];
  if (baseTool === undefined) throw new Error("runtime has no tools");
  const hostTool = { ...baseTool, name: "record_decision" };
  const deps = createAgentDeps(
    { approve: async () => false, tools: [...runtime.tools, hostTool] },
    runtime,
  );

  expect(deps.tools.map((tool) => tool.name)).toContain("record_decision");
});
