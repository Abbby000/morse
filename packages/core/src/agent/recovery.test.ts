import { expect, test } from "bun:test";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { z } from "zod";
import type {
  AccountId,
  AgentEvent,
  CredentialSource,
  ModelProvider,
  ToolEntry,
  TurnOutput,
} from "@morse/core";
import { scriptedProvider } from "../providers/scripted.ts";
import { createAgent } from "./agent";
import {
  backendUrl,
  CATALOG,
  MODEL_INFO,
  sse,
  startCodexBackend,
  testDeps,
  writeAuthFile,
} from "./agent-support.test";
import { MorseError } from "./errors";

test("an aborted run stops as cancelled, not as a network error", async () => {
  const workspace = await mkdtemp(join(tmpdir(), "morse-loop-"));
  const agent = createAgent({
    cwd: workspace,
    deps: testDeps(join(workspace, "auth.json"), "http://localhost:1"),
  });
  const controller = new AbortController();
  controller.abort();
  let caught: unknown;
  try {
    await agent.run("hello", { signal: controller.signal });
  } catch (error) {
    caught = error;
  }
  expect(caught).toBeInstanceOf(MorseError);
  expect((caught as MorseError).kind).toBe("cancelled");
});

test("an abort during readiness stops before the run starts", async () => {
  const workspace = await mkdtemp(join(tmpdir(), "morse-loop-"));
  const controller = new AbortController();
  let modelCalls = 0;
  const model: ModelProvider = {
    async streamTurn() {
      modelCalls += 1;
      return {
        text: "should not run",
        calls: [],
        continuation: [],
        usage: { inputTokens: 1, outputTokens: 1 },
      };
    },
  };
  const credentials: CredentialSource = {
    access: async () => ({ bearer: "b", account: "acct" as AccountId }),
    invalidate: async () => {},
  };
  const agent = createAgent({
    cwd: workspace,
    deps: testDeps(join(workspace, "auth.json"), "http://localhost:1", {
      model,
      credentials,
      models: {
        list: async () => {
          controller.abort();
          return [MODEL_INFO];
        },
      },
    }),
  });

  const events: AgentEvent[] = [];
  let caught: unknown;
  try {
    await agent.run("hello", {
      signal: controller.signal,
      onEvent: (event) => events.push(event),
    });
  } catch (error) {
    caught = error;
  }
  expect(caught).toBeInstanceOf(MorseError);
  expect((caught as MorseError).kind).toBe("cancelled");
  expect(events).toEqual([]);
  expect(modelCalls).toBe(0);
});

test("a transient provider error is retried and the run recovers", async () => {
  const workspace = await mkdtemp(join(tmpdir(), "morse-loop-"));
  const authFile = await writeAuthFile(workspace);

  const { server, bodies } = startCodexBackend(async (request, bodies) => {
    const url = new URL(request.url);
    if (url.pathname.endsWith("/models")) return Response.json(CATALOG);
    bodies.push(await request.text());
    if (bodies.length === 1) {
      return new Response("upstream said 503", { status: 503 });
    }
    return sse([
      { type: "response.output_text.delta", delta: "recovered" },
      {
        type: "response.completed",
        response: { usage: { input_tokens: 3, output_tokens: 2 } },
      },
    ]);
  });

  try {
    const agent = createAgent({
      cwd: workspace,
      reasoning: { effort: "low" },
      deps: testDeps(authFile, backendUrl(server)),
    });

    const result = await agent.run("say hi");

    expect(result.stopReason).toBe("end_turn");
    expect(result.text).toBe("recovered");
    expect(bodies.length).toBe(2);
  } finally {
    server.stop(true);
  }
});

test("a transient retry resets a partial stream before replaying the turn", async () => {
  const workspace = await mkdtemp(join(tmpdir(), "morse-loop-"));
  let calls = 0;
  const model: ModelProvider = {
    async streamTurn(request) {
      calls += 1;
      request.onDelta({ kind: "text", text: "partial " });
      if (calls === 1) throw new MorseError("provider", "upstream 503", 503);
      request.onDelta({ kind: "text", text: "done" });
      return {
        text: "partial done",
        calls: [],
        continuation: [],
        usage: { inputTokens: 3, outputTokens: 2 },
      };
    },
  };
  const credentials: CredentialSource = {
    access: async () => ({ bearer: "b", account: "acct" as AccountId }),
    invalidate: async () => {},
  };
  const agent = createAgent({
    cwd: workspace,
    deps: testDeps(join(workspace, "auth.json"), "http://localhost:1", {
      model,
      credentials,
      models: { list: async () => [MODEL_INFO] },
    }),
  });

  const events: AgentEvent[] = [];
  const result = await agent.run("hello", {
    onEvent: (event) => events.push(event),
  });

  let streamed = "";
  for (const event of events) {
    if (event.type === "assistant_reset") streamed = "";
    if (event.type === "assistant_text_delta") streamed += event.text;
  }
  expect(result.text).toBe("partial done");
  expect(streamed).toBe("partial done");
  expect(
    events.filter((event) => event.type === "assistant_reset"),
  ).toHaveLength(1);
});

test("a 401 invalidates the cached token and the run retries once and completes", async () => {
  const workspace = await mkdtemp(join(tmpdir(), "morse-loop-"));
  const authFile = await writeAuthFile(workspace);

  let responses = 0;
  const { server, bodies } = startCodexBackend(async (request, bodies) => {
    const url = new URL(request.url);
    if (url.pathname.endsWith("/models")) return Response.json(CATALOG);
    responses += 1;
    if (responses === 1) {
      return new Response("unauthorized", { status: 401 });
    }
    return sse([
      { type: "response.output_text.delta", delta: "second attempt" },
      {
        type: "response.completed",
        response: { usage: { input_tokens: 3, output_tokens: 2 } },
      },
    ]);
  });

  try {
    const agent = createAgent({
      cwd: workspace,
      reasoning: { effort: "low" },
      deps: testDeps(authFile, backendUrl(server)),
    });
    const result = await agent.run("say hi");
    expect(result.stopReason).toBe("end_turn");
    expect(result.text).toBe("second attempt");
    expect(responses).toBe(2);
  } finally {
    server.stop(true);
  }
});

test("an abort during the provider call stops before any tool runs", async () => {
  const workspace = await mkdtemp(join(tmpdir(), "morse-abort-provider-"));
  let toolRuns = 0;
  const probe: ToolEntry = {
    name: "probe",
    description: "counts runs",
    schema: z.object({}),
    async execute() {
      toolRuns += 1;
      return { ok: true, output: "ran" };
    },
  };
  const controller = new AbortController();
  const model: ModelProvider = {
    streamTurn: (request) =>
      new Promise<TurnOutput>((_resolve, reject) => {
        request.signal.addEventListener(
          "abort",
          () => reject(new MorseError("cancelled", "run aborted by provider")),
          { once: true },
        );
      }),
  };
  const agent = createAgent({
    cwd: workspace,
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

  const running = agent.run("go", { signal: controller.signal });
  await Bun.sleep(50);
  controller.abort();
  let caught: unknown;
  try {
    await running;
  } catch (error) {
    caught = error;
  }

  expect((caught as MorseError).kind).toBe("cancelled");
  expect(toolRuns).toBe(0);
});

test("an abort during a long tool call stops the run", async () => {
  const workspace = await mkdtemp(join(tmpdir(), "morse-abort-tool-"));
  const controller = new AbortController();
  const slow: ToolEntry = {
    name: "slow",
    description: "waits until aborted",
    schema: z.object({}),
    async execute(_args, ctx) {
      await new Promise<void>((_resolve, reject) => {
        ctx.signal.addEventListener(
          "abort",
          () => reject(new MorseError("cancelled", "tool aborted")),
          { once: true },
        );
      });
      return { ok: true, output: "finished" };
    },
  };
  const agent = createAgent({
    cwd: workspace,
    deps: testDeps(join(workspace, "auth.json"), "http://localhost:1", {
      model: scriptedProvider([
        { calls: [{ id: "c1", name: "slow", args: {} }] },
        { text: "never reached" },
      ]),
      credentials: {
        access: async () => ({ bearer: "b", account: "acct" as AccountId }),
        invalidate: async () => {},
      },
      models: { list: async () => [MODEL_INFO] },
      tools: [slow],
    }),
  });

  const running = agent.run("go", { signal: controller.signal });
  await Bun.sleep(50);
  controller.abort();
  let caught: unknown;
  try {
    await running;
  } catch (error) {
    caught = error;
  }

  expect((caught as MorseError).kind).toBe("cancelled");
});
