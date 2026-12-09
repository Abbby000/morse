import { expect, test } from "bun:test";
import { createOutputStore, type Agent, type HistoryItem } from "@morse/core";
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

test("deps carry a working output store by default", () => {
  const runtime = createCoreRuntime();
  const deps = createAgentDeps({ approve: async () => false }, runtime);

  if (deps.outputStore === undefined)
    throw new Error("deps carry no output store");
  const ref = deps.outputStore.put("full tool output");
  expect(deps.outputStore.expand(ref)).toBe("full tool output");
});

test("a host output store is shared across deps rebuilds", () => {
  const runtime = createCoreRuntime();
  const store = createOutputStore();
  const options = { approve: async () => false, outputStore: store };
  const before = createAgentDeps(options, runtime);
  const after = createAgentDeps(options, runtime);

  expect(before.outputStore).toBe(store);
  expect(after.outputStore).toBe(store);
  const ref = before.outputStore?.put("capped before a reload");
  expect(after.outputStore?.expand(ref ?? "")).toBe("capped before a reload");
});

test("deps carry a policy gate and a world model by default", () => {
  const runtime = createCoreRuntime();
  const deps = createAgentDeps({ approve: async () => false }, runtime);

  expect(deps.pep).toBeDefined();
  expect(deps.worldModel).toBeDefined();
});

test("the policy gate and the world model share one instance", () => {
  const runtime = createCoreRuntime();
  const deps = createAgentDeps({ approve: async () => false }, runtime);

  if (deps.pep === undefined) throw new Error("deps carry no policy gate");
  if (deps.worldModel === undefined)
    throw new Error("deps carry no world model");
  const action = {
    id: "edit-1",
    capability: "edit",
    params: { path: "srcx.ts" },
  };
  const denied = deps.pep.evaluate({ action, mode: "apply" });
  expect(denied.decision.allow).toBe(false);
  expect(denied.decision.reason).toContain("fresh-read-receipt:srcx.ts");

  deps.worldModel.recordRead("srcx.ts", "abc");
  deps.worldModel.observeFile("srcx.ts", "abc");
  const allowed = deps.pep.evaluate({ action, mode: "apply" });
  expect(allowed.decision.allow).toBe(true);
});

test("the policy gate allows host-provided tools without a pack entry", () => {
  const runtime = createCoreRuntime();
  const deps = createAgentDeps({ approve: async () => false }, runtime);

  if (deps.pep === undefined) throw new Error("deps carry no policy gate");
  const custom = deps.pep.evaluate({
    action: {
      id: "decision-1",
      capability: "record_decision",
      params: {},
    },
    mode: "apply",
  });
  expect(custom.decision.allow).toBe(true);
});
