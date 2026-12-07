import { expect, test } from "bun:test";
import { mkdtemp, writeFile } from "node:fs/promises";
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

test("the loop runs a tool, feeds the result back, and returns the final answer", async () => {
  const workspace = await mkdtemp(join(tmpdir(), "morse-loop-"));
  await writeFile(join(workspace, "note.txt"), "the file says hello\n");
  const authFile = await writeAuthFile(workspace);

  const { server, bodies } = startCodexBackend(async (request, bodies) => {
    const url = new URL(request.url);
    if (url.pathname.endsWith("/models")) {
      return Response.json(CATALOG);
    }
    if (url.pathname.endsWith("/responses")) {
      bodies.push(await request.text());
      if (bodies.length === 1) {
        return sse([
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
      }
      return sse([
        {
          type: "response.output_text.delta",
          delta: "the note says hello",
        },
        {
          type: "response.completed",
          response: { usage: { input_tokens: 20, output_tokens: 6 } },
        },
      ]);
    }
    return new Response("not found", { status: 404 });
  });

  try {
    const agent = createAgent({
      cwd: workspace,
      reasoning: { effort: "low" },
      deps: testDeps(authFile, backendUrl(server), {
        approval: { approve: async () => true },
      }),
    });

    const result = await agent.run("read note.txt");

    expect(result.stopReason).toBe("end_turn");
    expect(result.text).toBe("the note says hello");
    expect(result.usage.inputTokens).toBe(30);
    expect(result.usage.outputTokens).toBe(11);

    expect(bodies.length).toBe(2);
    expect(bodies[0]).toContain("read note.txt");
    expect(bodies[0]).toContain('"name":"read"');
    expect(bodies[1]).toContain('"type":"function_call"');
    expect(bodies[1]).toContain('"type":"function_call_output"');
    expect(bodies[1]).toContain("the file says hello");
  } finally {
    server.stop(true);
  }
});

test("tool_call is emitted before the tool executes", async () => {
  const workspace = await mkdtemp(join(tmpdir(), "morse-loop-"));
  const authFile = await writeAuthFile(workspace);
  const order: string[] = [];
  const probe: ToolEntry = {
    name: "probe",
    description: "probe the event order",
    schema: z.object({ value: z.string() }),
    async execute() {
      order.push("execute");
      return { ok: true, output: "probed" };
    },
  };

  const { server, bodies } = startCodexBackend(async (request, bodies) => {
    const url = new URL(request.url);
    if (url.pathname.endsWith("/models")) return Response.json(CATALOG);
    if (url.pathname.endsWith("/responses")) {
      bodies.push(await request.text());
      if (bodies.length === 1) {
        return sse([
          {
            type: "response.output_item.done",
            item: {
              type: "function_call",
              call_id: "call_probe",
              name: "probe",
              arguments: JSON.stringify({ value: "x" }),
            },
          },
          {
            type: "response.completed",
            response: { usage: { input_tokens: 4, output_tokens: 2 } },
          },
        ]);
      }
      return sse([
        { type: "response.output_text.delta", delta: "done" },
        {
          type: "response.completed",
          response: { usage: { input_tokens: 5, output_tokens: 1 } },
        },
      ]);
    }
    return new Response("not found", { status: 404 });
  });

  try {
    const agent = createAgent({
      cwd: workspace,
      reasoning: { effort: "low" },
      deps: testDeps(authFile, backendUrl(server), { tools: [probe] }),
    });
    const result = await agent.run("run probe", {
      onEvent: (event) => {
        if (event.type === "tool_call" || event.type === "tool_result") {
          order.push(event.type);
        }
      },
    });
    expect(result.stopReason).toBe("end_turn");
    expect(order).toEqual(["tool_call", "execute", "tool_result"]);
  } finally {
    server.stop(true);
  }
});

test("an empty prompt is rejected before the model is called", async () => {
  const workspace = await mkdtemp(join(tmpdir(), "morse-loop-"));
  let calls = 0;
  const model: ModelProvider = {
    async streamTurn() {
      calls += 1;
      return {
        text: "unused",
        calls: [],
        continuation: [],
        usage: { inputTokens: 1, outputTokens: 1 },
      };
    },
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
    }),
  });
  let caught: unknown;
  try {
    await agent.run("   ");
  } catch (error) {
    caught = error;
  }
  expect(caught).toBeInstanceOf(MorseError);
  expect((caught as MorseError).kind).toBe("provider");
  expect(calls).toBe(0);
});

test("a scripted provider drives one deterministic loop turn with no backend", async () => {
  const workspace = await mkdtemp(join(tmpdir(), "morse-scripted-"));
  const model = scriptedProvider([
    {
      text: "scripted answer",
      usage: { inputTokens: 7, outputTokens: 3 },
    },
  ]);
  const agent = createAgent({
    cwd: workspace,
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
    onEvent: (event) => {
      events.push(event);
    },
  });
  expect(result.stopReason).toBe("end_turn");
  expect(model.remaining()).toBe(0);
  expect(model.requests()).toHaveLength(1);
  expect(
    events.some(
      (event) =>
        event.type === "assistant_text_delta" &&
        event.text === "scripted answer",
    ),
  ).toBe(true);
});

test("acceptance criteria are verified from successful tool evidence", async () => {
  const workspace = await mkdtemp(join(tmpdir(), "morse-verify-"));
  await writeFile(join(workspace, "a.ts"), "export const a = 1;\n");
  const model = scriptedProvider([
    { calls: [{ id: "c1", name: "read", args: { path: "a.ts" } }] },
    { text: "done" },
  ]);
  const agent = createAgent({
    cwd: workspace,
    deps: testDeps(join(workspace, "auth.json"), "http://localhost:1", {
      model,
      credentials: {
        access: async () => ({ bearer: "b", account: "acct" as AccountId }),
        invalidate: async () => {},
      },
      models: { list: async () => [MODEL_INFO] },
    }),
  });
  const result = await agent.run("read a.ts", {
    acceptance: [
      { id: "read-a", type: "file_read", subject: "a.ts", tool: "read" },
    ],
  });
  expect(result.stopReason).toBe("end_turn");
  expect(result.verification).toBe("verified");
});

test("a run with acceptance criteria but no tool evidence is unverified", async () => {
  const workspace = await mkdtemp(join(tmpdir(), "morse-unverified-"));
  const model = scriptedProvider([{ text: "done" }]);
  const agent = createAgent({
    cwd: workspace,
    deps: testDeps(join(workspace, "auth.json"), "http://localhost:1", {
      model,
      credentials: {
        access: async () => ({ bearer: "b", account: "acct" as AccountId }),
        invalidate: async () => {},
      },
      models: { list: async () => [MODEL_INFO] },
    }),
  });
  const result = await agent.run("answer", {
    acceptance: [
      { id: "read-a", type: "file_read", subject: "a.ts", tool: "read" },
    ],
  });
  expect(result.verification).toBe("unverified");
});

test("a failed tool refutes its acceptance criterion", async () => {
  const workspace = await mkdtemp(join(tmpdir(), "morse-refuted-"));
  const model = scriptedProvider([
    { calls: [{ id: "c1", name: "read", args: { path: "missing.ts" } }] },
    { text: "done" },
  ]);
  const agent = createAgent({
    cwd: workspace,
    deps: testDeps(join(workspace, "auth.json"), "http://localhost:1", {
      model,
      credentials: {
        access: async () => ({ bearer: "b", account: "acct" as AccountId }),
        invalidate: async () => {},
      },
      models: { list: async () => [MODEL_INFO] },
    }),
  });
  const result = await agent.run("read missing.ts", {
    acceptance: [
      {
        id: "read-missing",
        type: "file_read",
        subject: "missing.ts",
        tool: "read",
      },
    ],
  });
  expect(result.verification).toBe("refuted");
});

test("the loop stops when the model asks for no tools", async () => {
  const workspace = await mkdtemp(join(tmpdir(), "morse-loop-"));
  const authFile = await writeAuthFile(workspace);

  const { server, bodies } = startCodexBackend(async (request, bodies) => {
    const url = new URL(request.url);
    if (url.pathname.endsWith("/models")) return Response.json(CATALOG);
    return sse([
      { type: "response.output_text.delta", delta: "nothing to do" },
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

    const result = await agent.run("say nothing");
    expect(result.stopReason).toBe("end_turn");
    expect(result.text).toBe("nothing to do");
  } finally {
    server.stop(true);
  }
});
