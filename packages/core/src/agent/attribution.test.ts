import { expect, test } from "bun:test";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { z } from "zod";
import type {
  AccountId,
  AgentEvent,
  ModelProvider,
  ToolEntry,
} from "@morse/core";
import { scriptedProvider } from "../providers/scripted.ts";
import { createAgent } from "./agent";
import { MODEL_INFO, testDeps } from "./agent-support.test";

test("each turn event carries prompt and completion token counts from the scripted provider", async () => {
  const workspace = await mkdtemp(join(tmpdir(), "morse-attribution-"));
  let clock = 0;
  const scripted = scriptedProvider([
    {
      calls: [{ id: "c1", name: "probe", args: {} }],
      usage: { inputTokens: 10, outputTokens: 5 },
    },
    { text: "done", usage: { inputTokens: 20, outputTokens: 6 } },
  ]);
  const model: ModelProvider = {
    async streamTurn(request) {
      clock += 120;
      return scripted.streamTurn(request);
    },
  };
  const probe: ToolEntry = {
    name: "probe",
    description: "advances the fake clock",
    schema: z.object({}),
    async execute() {
      clock += 45;
      return { ok: true, output: "probed" };
    },
  };
  const agent = createAgent({
    cwd: workspace,
    now: () => clock,
    deps: testDeps(join(workspace, "auth.json"), "http://localhost:1", {
      model,
      credentials: {
        access: async () => ({ bearer: "b", account: "acct" as AccountId }),
        invalidate: async () => {},
      },
      models: { list: async () => [MODEL_INFO] },
      tools: [probe],
    }),
  });

  const events: AgentEvent[] = [];
  const result = await agent.run("go", {
    onEvent: (event) => events.push(event),
  });

  expect(result.stopReason).toBe("end_turn");
  expect(result.usage).toEqual({ inputTokens: 30, outputTokens: 11 });
  expect(
    events
      .filter((event) => event.type === "usage")
      .map((event) => event.usage),
  ).toEqual([
    { inputTokens: 10, outputTokens: 5 },
    { inputTokens: 20, outputTokens: 6 },
  ]);
  expect(
    events
      .filter((event) => event.type === "usage")
      .map((event) => event.purpose),
  ).toEqual(["turn", "turn"]);
  const complete = events.find((event) => event.type === "run_complete");
  expect(complete).toMatchObject({
    type: "run_complete",
    stopReason: "end_turn",
    usage: { inputTokens: 30, outputTokens: 11 },
    durationMs: 285,
    latency: { modelMs: 240, frameworkMs: 45 },
    model: "test-model",
  });
});

test("framework and model latency are recorded separately", async () => {
  const workspace = await mkdtemp(join(tmpdir(), "morse-latency-"));
  let clock = 0;
  const scripted = scriptedProvider([
    { text: "done", usage: { inputTokens: 7, outputTokens: 3 } },
  ]);
  const model: ModelProvider = {
    async streamTurn(request) {
      clock += 120;
      return scripted.streamTurn(request);
    },
  };
  const agent = createAgent({
    cwd: workspace,
    now: () => clock,
    deps: testDeps(join(workspace, "auth.json"), "http://localhost:1", {
      model,
      credentials: {
        access: async () => ({ bearer: "b", account: "acct" as AccountId }),
        invalidate: async () => {},
      },
      models: { list: async () => [MODEL_INFO] },
    }),
  });

  const events: AgentEvent[] = [];
  const result = await agent.run("go", {
    onEvent: (event) => events.push(event),
  });

  expect(result.stopReason).toBe("end_turn");
  expect(
    events
      .filter((event) => event.type === "usage")
      .map((event) => event.usage),
  ).toEqual([{ inputTokens: 7, outputTokens: 3 }]);
  const complete = events.find((event) => event.type === "run_complete");
  expect(complete).toMatchObject({
    type: "run_complete",
    stopReason: "end_turn",
    durationMs: 120,
    latency: { modelMs: 120, frameworkMs: 0 },
  });
});
