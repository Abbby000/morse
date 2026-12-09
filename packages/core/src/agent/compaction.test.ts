import { expect, test } from "bun:test";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { AgentEvent } from "@morse/core";
import { createAgent } from "./agent";
import {
  backendUrl,
  CATALOG,
  sse,
  startCodexBackend,
  testDeps,
  writeAuthFile,
} from "./agent-support.test";

test("a run that cannot compact still returns the last answer", async () => {
  const workspace = await mkdtemp(join(tmpdir(), "morse-loop-"));
  await writeFile(join(workspace, "note.txt"), "hello\n");
  const authFile = await writeAuthFile(workspace);

  const smallCatalog = {
    models: [{ ...CATALOG.models[0]!, context_window: 100 }],
  };

  const { server } = startCodexBackend(async (request) => {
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
    for (const kept of [
      "goal",
      "acceptance criteria",
      "plan",
      "read receipts",
      "claims",
      "constraints",
    ]) {
      expect(bodies[0]).toContain(kept);
    }
    expect(bodies[1]).toContain("handover note: edited auth flow");
  } finally {
    server.stop(true);
  }
});
