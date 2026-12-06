import { expect, test } from "bun:test";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { z } from "zod";
import type {
  AccountId,
  AgentEvent,
  CredentialSource,
  Deps,
  KeyId,
  ModelProvider,
  ProviderId,
  SessionStore,
  ToolEntry,
  TurnOutput,
} from "@morse/core";
import { createCoreRuntime, type HistoryItem } from "@morse/core";
import { createFileSessionStore } from "@morse/adapters-local";
import { scriptedProvider } from "../providers/scripted.ts";
import { createAgent } from "./agent";
import {
  backendUrl,
  CATALOG,
  count,
  MODEL_INFO,
  scriptedAgent,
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

test("two agents keep their providers and credentials separate", async () => {
  const workspaceA = await mkdtemp(join(tmpdir(), "morse-loop-"));
  const workspaceB = await mkdtemp(join(tmpdir(), "morse-loop-"));

  type Seen = { bearer: string; account: string; prompt: string };

  function fakeProvider(text: string, seen: Seen[]): ModelProvider {
    return {
      streamTurn: async (request) => {
        const first = request.history[0];
        seen.push({
          bearer: request.bearer,
          account: request.account,
          prompt: first && "text" in first ? first.text : "",
        });
        request.onDelta({ kind: "text", text });
        return {
          text,
          calls: [],
          continuation: [],
          usage: { inputTokens: 1, outputTokens: 1 },
        };
      },
    };
  }

  function fakeCredentials(bearer: string, account: string): CredentialSource {
    return {
      access: async () => ({ bearer, account: account as AccountId }),
      invalidate: async () => {},
    };
  }

  const seenA: Seen[] = [];
  const seenB: Seen[] = [];
  const catalog = { list: async () => [MODEL_INFO] };
  const agentA = createAgent({
    cwd: workspaceA,
    reasoning: { effort: "low" },
    deps: testDeps(join(workspaceA, "auth.json"), "http://localhost:1", {
      model: fakeProvider("answer from A", seenA),
      credentials: fakeCredentials("bearer-a", "acct-a"),
      models: catalog,
    }),
  });
  const agentB = createAgent({
    cwd: workspaceB,
    reasoning: { effort: "low" },
    deps: testDeps(join(workspaceB, "auth.json"), "http://localhost:1", {
      model: fakeProvider("answer from B", seenB),
      credentials: fakeCredentials("bearer-b", "acct-b"),
      models: catalog,
    }),
  });

  const [resultA, resultB] = await Promise.all([
    agentA.run("prompt A"),
    agentB.run("prompt B"),
  ]);

  expect(resultA?.text).toBe("answer from A");
  expect(resultB?.text).toBe("answer from B");
  expect(seenA).toEqual([
    { bearer: "bearer-a", account: "acct-a", prompt: "prompt A" },
  ]);
  expect(seenB).toEqual([
    { bearer: "bearer-b", account: "acct-b", prompt: "prompt B" },
  ]);
});

test("routing metadata reaches the model on the first turn", async () => {
  const workspace = await mkdtemp(join(tmpdir(), "morse-loop-"));
  const seen: Array<{ bearer: string; provider?: string; key?: string }> = [];
  const model: ModelProvider = {
    async streamTurn(request) {
      seen.push({
        bearer: request.bearer,
        provider:
          request.providerId === undefined
            ? undefined
            : String(request.providerId),
        key: request.keyId === undefined ? undefined : String(request.keyId),
      });
      request.onDelta({ kind: "text", text: "routed" });
      return {
        text: "routed",
        calls: [],
        continuation: [],
        usage: { inputTokens: 1, outputTokens: 1 },
      };
    },
  };
  const credentials: CredentialSource = {
    access: async () => ({
      bearer: "sk-connect",
      account: "acct-connect" as AccountId,
      providerId: "openai" as ProviderId,
      keyId: "key_a" as KeyId,
    }),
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

  const result = await agent.run("hello");
  expect(result.text).toBe("routed");
  expect(seen).toEqual([
    { bearer: "sk-connect", provider: "openai", key: "key_a" },
  ]);
});

test("an auth retry keeps the replacement key's routing metadata", async () => {
  const workspace = await mkdtemp(join(tmpdir(), "morse-loop-"));
  const seen: string[] = [];
  let invalidations = 0;
  let accessCount = 0;
  const model: ModelProvider = {
    async streamTurn(request) {
      seen.push(`${String(request.providerId)}:${String(request.keyId)}`);
      if (seen.length === 1) throw new MorseError("auth", "key expired");
      request.onDelta({ kind: "text", text: "after failover" });
      return {
        text: "after failover",
        calls: [],
        continuation: [],
        usage: { inputTokens: 1, outputTokens: 1 },
      };
    },
  };
  const credentials: CredentialSource = {
    access: async () => {
      accessCount += 1;
      const stale = accessCount === 1;
      return {
        bearer: stale ? "stale" : "fresh",
        account: "acct-connect" as AccountId,
        providerId: "openai" as ProviderId,
        keyId: (stale ? "key_a" : "key_b") as KeyId,
      };
    },
    invalidate: async () => {
      invalidations += 1;
    },
  };

  const agent = createAgent({
    cwd: workspace,
    deps: testDeps(join(workspace, "auth.json"), "http://localhost:1", {
      model,
      credentials,
      models: { list: async () => [MODEL_INFO] },
    }),
  });

  const result = await agent.run("hello");
  expect(result.text).toBe("after failover");
  expect(invalidations).toBe(1);
  expect(seen).toEqual(["openai:key_a", "openai:key_b"]);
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

test("a run that cannot compact still returns the last answer", async () => {
  const workspace = await mkdtemp(join(tmpdir(), "morse-loop-"));
  await writeFile(join(workspace, "note.txt"), "hello\n");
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
    expect(result.text).toBe("partial answer");
  } finally {
    server.stop(true);
  }
});

test("an oversized newest group stops before compaction is attempted", async () => {
  const workspace = await mkdtemp(join(tmpdir(), "morse-loop-"));
  const authFile = await writeAuthFile(workspace);
  const tinyCatalog = {
    models: [
      {
        ...CATALOG.models[0]!,
        context_window: 100,
        auto_compact_token_limit: 1,
      },
    ],
  };
  const { server, bodies } = startCodexBackend(async (request, bodies) => {
    const url = new URL(request.url);
    if (url.pathname.endsWith("/models")) return Response.json(tinyCatalog);
    bodies.push(await request.text());
    return sse([
      {
        type: "response.output_text.delta",
        delta: "should not run",
      },
      {
        type: "response.completed",
        response: { usage: { input_tokens: 1, output_tokens: 1 } },
      },
    ]);
  });

  try {
    const agent = createAgent({
      cwd: workspace,
      reasoning: { effort: "low" },
      deps: testDeps(authFile, backendUrl(server)),
    });
    agent.resume([
      { role: "user", text: "x".repeat(1000) },
      { role: "assistant", text: "old answer" },
    ]);

    const events: AgentEvent[] = [];
    const result = await agent.run("new task", {
      onEvent: (event) => events.push(event),
    });

    expect(result.stopReason).toBe("context_limit");
    expect(bodies).toHaveLength(0);
    expect(
      events.some(
        (event) =>
          event.type === "run_complete" && event.stopReason === "context_limit",
      ),
    ).toBe(true);
    expect(events.some((event) => event.type === "compaction")).toBe(false);
  } finally {
    server.stop(true);
  }
});

test("compaction retries a transient summary failure and counts its usage", async () => {
  const workspace = await mkdtemp(join(tmpdir(), "morse-loop-"));
  const authFile = await writeAuthFile(workspace);
  const smallCatalog = {
    models: [
      {
        ...CATALOG.models[0]!,
        context_window: 100,
        auto_compact_token_limit: 6,
      },
    ],
  };
  let responses = 0;
  const { server, bodies } = startCodexBackend(async (request, bodies) => {
    const url = new URL(request.url);
    if (url.pathname.endsWith("/models")) return Response.json(smallCatalog);
    const body = await request.text();
    bodies.push(body);
    responses += 1;
    if (responses === 1) return new Response("upstream 503", { status: 503 });
    const isSummary = body.includes("Compress this session transcript");
    return sse([
      {
        type: "response.output_text.delta",
        delta: isSummary
          ? "handover note: edited auth flow"
          : "final answer after compaction",
      },
      {
        type: "response.completed",
        response: { usage: { input_tokens: 7, output_tokens: 3 } },
      },
    ]);
  });

  try {
    const agent = createAgent({
      cwd: workspace,
      reasoning: { effort: "low" },
      deps: testDeps(authFile, backendUrl(server)),
    });
    agent.resume([
      { role: "user", text: "old task" },
      { role: "assistant", text: "old answer" },
      { role: "user", text: "second task" },
    ]);

    const result = await agent.run("third task");

    expect(result.stopReason).toBe("end_turn");
    expect(result.text).toBe("final answer after compaction");
    expect(result.usage).toEqual({ inputTokens: 14, outputTokens: 6 });
    expect(bodies.length).toBe(3);
    expect(bodies[2]).toContain("handover note: edited auth flow");
  } finally {
    server.stop(true);
  }
});

test("compaction summarizes dropped history and injects the handover into the next turn", async () => {
  const workspace = await mkdtemp(join(tmpdir(), "morse-loop-"));
  const authFile = await writeAuthFile(workspace);

  const tinyCatalog = {
    models: [
      {
        ...CATALOG.models[0]!,
        context_window: 100,
        auto_compact_token_limit: 6,
      },
    ],
  };

  const { server, bodies } = startCodexBackend(async (request, bodies) => {
    const url = new URL(request.url);
    if (url.pathname.endsWith("/models")) return Response.json(tinyCatalog);
    const body = await request.text();
    bodies.push(body);
    const isSummary = body.includes("Compress this session transcript");
    return sse([
      {
        type: "response.output_text.delta",
        delta: isSummary
          ? "handover note: edited auth flow"
          : "final answer after compaction",
      },
      {
        type: "response.completed",
        response: { usage: { input_tokens: 5, output_tokens: 3 } },
      },
    ]);
  });

  try {
    const agent = createAgent({
      cwd: workspace,
      reasoning: { effort: "low" },
      deps: testDeps(authFile, backendUrl(server)),
    });
    agent.resume([
      { role: "user", text: "old task" },
      { role: "assistant", text: "old answer" },
      { role: "user", text: "second task" },
    ]);

    const events: AgentEvent[] = [];
    const result = await agent.run("third task", {
      onEvent: (event) => events.push(event),
    });

    expect(result.stopReason).toBe("end_turn");
    expect(result.text).toBe("final answer after compaction");
    expect(
      events.some(
        (event) => event.type === "compaction" && event.removed === 3,
      ),
    ).toBe(true);
    expect(bodies.length).toBe(2);
    expect(bodies[0]).toContain("old task");
    expect(bodies[0]).toContain("old answer");
    expect(bodies[0]).toContain("second task");
    expect(bodies[1]).toContain("handover note: edited auth flow");
  } finally {
    server.stop(true);
  }
});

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
