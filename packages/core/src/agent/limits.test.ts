import { expect, test } from "bun:test";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { AgentEvent } from "@morse/core";
import { createAgent } from "./agent";
import {
  backendUrl,
  CATALOG,
  count,
  scriptedAgent,
  sse,
  startCodexBackend,
  testDeps,
  writeAuthFile,
} from "./agent-support.test";

test("a run that hits the turn limit still returns the last answer", async () => {
  const workspace = await mkdtemp(join(tmpdir(), "morse-loop-"));
  await writeFile(join(workspace, "note.txt"), "hello\n");
  const authFile = await writeAuthFile(workspace);

  const { server, bodies } = startCodexBackend(async (request, bodies) => {
    const url = new URL(request.url);
    if (url.pathname.endsWith("/models")) return Response.json(CATALOG);
    return sse([
      { type: "response.output_text.delta", delta: "partial answer" },
      {
        type: "response.output_item.done",
        item: {
          type: "function_call",
          call_id: "call_1",
          name: "read",
          arguments: JSON.stringify({ path: "note.txt" }),
        },
      },
      {
        type: "response.completed",
        response: { usage: { input_tokens: 10, output_tokens: 5 } },
      },
    ]);
  });

  try {
    const agent = createAgent({
      cwd: workspace,
      reasoning: { effort: "low" },
      deps: testDeps(authFile, backendUrl(server)),
      maxTurns: 1,
    });
    const result = await agent.run("read note.txt");
    expect(result.stopReason).toBe("turn_limit");
    expect(result.text).toBe("partial answer");
  } finally {
    server.stop(true);
  }
});

test("a run stops feeding a tool that keeps repeating the same call", async () => {
  const workspace = await mkdtemp(join(tmpdir(), "morse-loop-"));
  await writeFile(join(workspace, "note.txt"), "the file says hello\n");
  const authFile = await writeAuthFile(workspace);

  const { server, bodies } = startCodexBackend(async (request, bodies) => {
    const url = new URL(request.url);
    if (url.pathname.endsWith("/models")) return Response.json(CATALOG);
    bodies.push(await request.text());
    return sse([
      {
        type: "response.output_item.done",
        item: {
          type: "function_call",
          call_id: `call_${bodies.length}`,
          name: "read",
          arguments: JSON.stringify({ path: "note.txt" }),
        },
      },
      {
        type: "response.completed",
        response: { usage: { input_tokens: 10, output_tokens: 5 } },
      },
    ]);
  });

  try {
    const agent = createAgent({
      cwd: workspace,
      reasoning: { effort: "low" },
      deps: testDeps(authFile, backendUrl(server), {
        approval: { approve: async () => true },
      }),
      maxTurns: 8,
    });

    const result = await agent.run("read note.txt");

    expect(result.stopReason).toBe("turn_limit");
    const last = bodies.at(-1) ?? "";
    expect(last).toContain("likely stuck in a loop");
    // The read really ran for the first few turns and then the loop stopped it.
    expect(count(last, "the file says hello")).toBe(3);
  } finally {
    server.stop(true);
  }
});

test("a run stops alternating repeated tool calls", async () => {
  const workspace = await mkdtemp(join(tmpdir(), "morse-loop-"));
  await writeFile(join(workspace, "a.txt"), "from a\n");
  await writeFile(join(workspace, "b.txt"), "from b\n");
  const authFile = await writeAuthFile(workspace);

  const { server, bodies } = startCodexBackend(async (request, bodies) => {
    const url = new URL(request.url);
    if (url.pathname.endsWith("/models")) return Response.json(CATALOG);
    bodies.push(await request.text());
    const path = bodies.length % 2 === 1 ? "a.txt" : "b.txt";
    return sse([
      {
        type: "response.output_item.done",
        item: {
          type: "function_call",
          call_id: `call_${bodies.length}`,
          name: "read",
          arguments: JSON.stringify({ path }),
        },
      },
      {
        type: "response.completed",
        response: { usage: { inputTokens: 10, outputTokens: 5 } },
      },
    ]);
  });

  try {
    const agent = createAgent({
      cwd: workspace,
      reasoning: { effort: "low" },
      deps: testDeps(authFile, backendUrl(server), {
        approval: { approve: async () => true },
      }),
      maxTurns: 8,
    });

    const result = await agent.run("alternate reads");
    expect(result.stopReason).toBe("turn_limit");
    const eighth = bodies[7] ?? "";
    expect(eighth).toContain("likely stuck in a loop");
  } finally {
    server.stop(true);
  }
});

test("a turn_limit stop reports the stop reason and non-empty text", async () => {
  const workspace = await mkdtemp(join(tmpdir(), "morse-loop-"));
  const authFile = await writeAuthFile(workspace);

  const { server, bodies } = startCodexBackend(async (request, bodies) => {
    const url = new URL(request.url);
    if (url.pathname.endsWith("/models")) return Response.json(CATALOG);
    return sse([
      { type: "response.output_text.delta", delta: "partial answer" },
      {
        type: "response.output_item.done",
        item: {
          type: "function_call",
          call_id: "call_1",
          name: "read",
          arguments: JSON.stringify({ path: "note.txt" }),
        },
      },
      {
        type: "response.completed",
        response: { usage: { input_tokens: 10, output_tokens: 5 } },
      },
    ]);
  });

  try {
    const agent = createAgent({
      cwd: workspace,
      reasoning: { effort: "low" },
      deps: testDeps(authFile, backendUrl(server)),
      maxTurns: 1,
    });
    const events: AgentEvent[] = [];
    const result = await agent.run("read note.txt", {
      onEvent: (event) => events.push(event),
    });
    expect(result.stopReason).toBe("turn_limit");
    expect(result.text.length).toBeGreaterThan(0);
    const complete = events.find((event) => event.type === "run_complete");
    expect(complete).toMatchObject({
      type: "run_complete",
      stopReason: "turn_limit",
    });
  } finally {
    server.stop(true);
  }
});

test("a context_limit stop reports the stop reason and non-empty text", async () => {
  const workspace = await mkdtemp(join(tmpdir(), "morse-loop-"));
  const authFile = await writeAuthFile(workspace);

  const smallCatalog = {
    models: [{ ...CATALOG.models[0]!, context_window: 100 }],
  };

  const { server, bodies } = startCodexBackend(async (request, bodies) => {
    const url = new URL(request.url);
    if (url.pathname.endsWith("/models")) return Response.json(smallCatalog);
    return sse([
      { type: "response.output_text.delta", delta: "partial answer" },
      {
        type: "response.output_item.done",
        item: {
          type: "function_call",
          call_id: "call_1",
          name: "read",
          arguments: JSON.stringify({ path: "note.txt" }),
        },
      },
      {
        type: "response.completed",
        response: { usage: { input_tokens: 1000, output_tokens: 5 } },
      },
    ]);
  });

  try {
    const agent = createAgent({
      cwd: workspace,
      reasoning: { effort: "low" },
      deps: testDeps(authFile, backendUrl(server)),
      maxTurns: 2,
    });
    const result = await agent.run("read note.txt");
    expect(result.stopReason).toBe("context_limit");
    expect(result.text.length).toBeGreaterThan(0);
  } finally {
    server.stop(true);
  }
});

test("creation rejects a maxTurns that is not a positive integer", async () => {
  const workspace = await mkdtemp(join(tmpdir(), "morse-limit-turns-"));
  for (const maxTurns of [0, -3, 2.5, Number.NaN]) {
    expect(() => scriptedAgent(workspace, [], { maxTurns })).toThrow(
      "maxTurns must be a positive integer",
    );
  }
});

test("a run stops when its token budget is spent", async () => {
  const workspace = await mkdtemp(join(tmpdir(), "morse-limit-tokens-"));
  const agent = scriptedAgent(
    workspace,
    [
      {
        text: "working",
        calls: [{ id: "c1", name: "read", args: { path: "missing.txt" } }],
        usage: { inputTokens: 100, outputTokens: 50 },
      },
      { text: "never reached", usage: { inputTokens: 5, outputTokens: 5 } },
    ],
    { maxTokens: 120 },
  );

  const result = await agent.run("go");

  expect(result.stopReason).toBe("token_limit");
  expect(result.usage.inputTokens + result.usage.outputTokens).toBe(150);
});

test("a run stops when its cost budget is spent and reports the cost", async () => {
  const workspace = await mkdtemp(join(tmpdir(), "morse-limit-cost-"));
  const agent = scriptedAgent(
    workspace,
    [
      {
        text: "working",
        calls: [{ id: "c1", name: "read", args: { path: "missing.txt" } }],
        usage: { inputTokens: 100, outputTokens: 50 },
      },
      { text: "never reached", usage: { inputTokens: 5, outputTokens: 5 } },
    ],
    {
      maxCostUsd: 0.1,
      tokenCost: { inputUsdPerToken: 0.001, outputUsdPerToken: 0.001 },
    },
  );

  const result = await agent.run("go");

  expect(result.stopReason).toBe("cost_limit");
  expect(result.costUsd).toBeCloseTo(0.15, 10);
});

test("a run inside its budgets ends normally and still reports cost", async () => {
  const workspace = await mkdtemp(join(tmpdir(), "morse-limit-ok-"));
  const agent = scriptedAgent(
    workspace,
    [{ text: "done", usage: { inputTokens: 10, outputTokens: 5 } }],
    {
      maxTokens: 1000,
      maxCostUsd: 1,
      tokenCost: { inputUsdPerToken: 0.001, outputUsdPerToken: 0.002 },
    },
  );

  const result = await agent.run("go");

  expect(result.stopReason).toBe("end_turn");
  expect(result.costUsd).toBeCloseTo(0.02, 10);
});

test("a run stops after too many tool failures in a row", async () => {
  const workspace = await mkdtemp(join(tmpdir(), "morse-limit-failures-"));
  const agent = scriptedAgent(
    workspace,
    [
      {
        calls: [{ id: "c1", name: "read", args: { path: "missing-one.txt" } }],
      },
      {
        calls: [{ id: "c2", name: "read", args: { path: "missing-two.txt" } }],
      },
      { text: "never reached" },
    ],
    { maxRepeatedFailures: 1 },
  );

  const result = await agent.run("go");

  expect(result.stopReason).toBe("failure_limit");
});

test("a cost budget without token prices is rejected when the agent is created", () => {
  const workspace = join(tmpdir(), "morse-limit-invalid-");
  expect(() =>
    scriptedAgent(workspace, [{ text: "x" }], { maxCostUsd: 1 }),
  ).toThrow(/token prices/);
});
