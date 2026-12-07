import { expect, test } from "bun:test";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { z } from "zod";
import type {
  AccountId,
  AgentEvent,
  ModelProvider,
  SessionStore,
  ToolEntry,
} from "@morse/core";
import { type HistoryItem } from "@morse/core";
import { createFileSessionStore } from "@morse/adapters-local";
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

test("agent persists and restores checkpoints through a session store, including opaque continuation", async () => {
  const workspace = await mkdtemp(join(tmpdir(), "morse-loop-"));
  const authFile = await writeAuthFile(workspace);
  const sessionPath = join(workspace, "session.json");
  const sessionStore = createFileSessionStore(sessionPath);

  const bodies: string[] = [];
  const { server } = startCodexBackend(async (request) => {
    const url = new URL(request.url);
    if (url.pathname.endsWith("/models")) return Response.json(CATALOG);
    const body = await request.text();
    bodies.push(body);
    const seen = body.includes("remember this");
    if (!seen) {
      return sse([
        { type: "response.output_text.delta", delta: "stored." },
        {
          type: "response.output_item.done",
          item: { type: "reasoning", encrypted_content: "opaque-1" },
        },
        {
          type: "response.completed",
          response: { usage: { input_tokens: 3, output_tokens: 2 } },
        },
      ]);
    }
    if (!body.includes("what did I say?")) {
      return sse([
        { type: "response.output_text.delta", delta: "stored." },
        {
          type: "response.output_item.done",
          item: { type: "reasoning", encrypted_content: "opaque-1" },
        },
        {
          type: "response.completed",
          response: { usage: { input_tokens: 3, output_tokens: 2 } },
        },
      ]);
    }
    return sse([
      { type: "response.output_text.delta", delta: "I remember." },
      {
        type: "response.completed",
        response: { usage: { input_tokens: 3, output_tokens: 2 } },
      },
    ]);
  });

  try {
    const first = createAgent({
      cwd: workspace,
      reasoning: { effort: "low" },
      deps: testDeps(authFile, backendUrl(server), { sessionStore }),
    });
    const firstResult = await first.run("remember this");
    expect(firstResult.stopReason).toBe("end_turn");
    const afterFirst = await Bun.file(sessionPath).text();
    expect(afterFirst).toContain("opaque-1");

    const second = createAgent({
      cwd: workspace,
      reasoning: { effort: "low" },
      deps: testDeps(authFile, backendUrl(server), { sessionStore }),
    });
    const refs = await second.listCheckpoints();
    expect(refs.length).toBeGreaterThan(0);
    const restored = await second.restore(refs[0]?.id);
    expect(restored).toBe(true);
    const snap = second.snapshot();
    const assistant = snap.find(
      (item) => "role" in item && item.role === "assistant",
    );
    expect(
      assistant && "continuation" in assistant
        ? assistant.continuation
        : undefined,
    ).toBeArray();
    const secondResult = await second.run("what did I say?");
    expect(secondResult.text).toBe("I remember.");
    expect(bodies.some((body) => body.includes("opaque-1"))).toBe(true);
  } finally {
    server.stop(true);
  }
});

test("a cancelled run persists the user prompt and completed tool round", async () => {
  const workspace = await mkdtemp(join(tmpdir(), "morse-loop-"));
  const authFile = await writeAuthFile(workspace);
  const controller = new AbortController();
  const saved: { history: readonly HistoryItem[]; cwd?: string }[] = [];
  const sessionStore: SessionStore = {
    save: async (checkpoint) => {
      saved.push({ history: checkpoint.history, cwd: checkpoint.cwd });
      return { id: checkpoint.id, createdAt: checkpoint.createdAt };
    },
    load: async () => null,
  };
  const probe: ToolEntry = {
    name: "probe",
    description: "abort after doing work",
    schema: z.object({}),
    async execute() {
      controller.abort();
      return { ok: true, output: "worked" };
    },
  };
  const { server } = startCodexBackend(async (request) => {
    const url = new URL(request.url);
    if (url.pathname.endsWith("/models")) return Response.json(CATALOG);
    return sse([
      {
        type: "response.output_item.done",
        item: {
          type: "function_call",
          call_id: "call_1",
          name: "probe",
          arguments: "{}",
        },
      },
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
      deps: testDeps(authFile, backendUrl(server), {
        approval: { approve: async () => true },
        tools: [probe],
        sessionStore,
      }),
    });
    let caught: unknown;
    try {
      await agent.run("hello", { signal: controller.signal });
    } catch (error) {
      caught = error;
    }
    expect((caught as MorseError).kind).toBe("cancelled");
    expect(saved).toHaveLength(1);
    expect(
      saved[0]?.history.some(
        (item) =>
          "role" in item && item.role === "user" && item.text === "hello",
      ),
    ).toBe(true);
    expect(saved[0]?.history.some((item) => "kind" in item)).toBe(true);
  } finally {
    server.stop(true);
  }
});

test("a checkpoint stores the resolved working directory", async () => {
  const workspace = await mkdtemp(join(tmpdir(), "morse-loop-"));
  const saved: { cwd?: string }[] = [];
  const sessionStore: SessionStore = {
    save: async (checkpoint) => {
      saved.push({ cwd: checkpoint.cwd });
      return { id: checkpoint.id, createdAt: checkpoint.createdAt };
    },
    load: async () => null,
  };
  const model: ModelProvider = {
    async streamTurn() {
      return {
        text: "ok",
        calls: [],
        continuation: [],
        usage: { inputTokens: 1, outputTokens: 1 },
      };
    },
  };
  const agent = createAgent({
    deps: testDeps(join(workspace, "auth.json"), "http://localhost:1", {
      model,
      credentials: {
        access: async () => ({ bearer: "b", account: "acct" as AccountId }),
        invalidate: async () => {},
      },
      models: { list: async () => [MODEL_INFO] },
      sessionStore,
    }),
  });
  await agent.run("hello");
  expect(saved[0]?.cwd).toBe(process.cwd());
});

test("a checkpoint failure is reported without failing the run", async () => {
  const workspace = await mkdtemp(join(tmpdir(), "morse-loop-"));
  const sessionStore: SessionStore = {
    save: async () => {
      throw new Error("disk full");
    },
    load: async () => null,
  };
  const model: ModelProvider = {
    async streamTurn() {
      return {
        text: "ok",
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
      sessionStore,
    }),
  });

  const events: AgentEvent[] = [];
  const result = await agent.run("hello", {
    onEvent: (event) => events.push(event),
  });
  expect(result.text).toBe("ok");
  expect(
    events.some(
      (event) =>
        event.type === "checkpoint_failed" && event.error === "disk full",
    ),
  ).toBe(true);
});
