import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  absolutePath,
  type FileSystem,
  type ToolContext,
  type ToolResult,
} from "@morse/core";
import {
  createConnectManager,
  createDecisionTools,
  type RemoteDeps,
} from "@morse/connect";

type FakeProvider = {
  readonly url: string;
  stop(): void;
};

function verifyToolContext(cwd: string): ToolContext {
  const fs: FileSystem = {
    async readFile() {
      return Buffer.from("export const verified = true;\n");
    },
    async writeFile() {},
    async lstat() {
      return { isDirectory: () => false, isSymbolicLink: () => false };
    },
    async readdir() {
      return [];
    },
    async realpath(path) {
      return path;
    },
    join(dir, name) {
      return join(dir, name);
    },
  };
  return {
    cwd: absolutePath(cwd),
    shell: "powershell",
    signal: new AbortController().signal,
    approve: async () => true,
    fs,
    runner: { run: async () => ({ ok: true, output: "" }) },
  };
}

function toolOutput(result: ToolResult): string {
  assert.ok(result.ok, "tool call succeeded");
  return result.ok ? result.output : "";
}

function frame(value: unknown): string {
  return `data: ${JSON.stringify(value)}\n\n`;
}

function sse(lines: readonly string[]): Response {
  return new Response(lines.join(""), {
    headers: { "content-type": "text/event-stream" },
  });
}

function startFakeProvider(): FakeProvider {
  const server = Bun.serve({
    port: 0,
    hostname: "127.0.0.1",
    async fetch(request) {
      const path = new URL(request.url).pathname;
      const googleKey = request.headers.get("x-goog-api-key");
      const anthropicKey = request.headers.get("x-api-key");
      const bearer = request.headers.get("authorization");

      if (path === "/models") {
        if (googleKey?.startsWith("google-") === true) {
          return Response.json({
            models: [
              {
                name: "models/gemini-test",
                displayName: "Gemini Test",
                inputTokenLimit: 12_000,
                supportedGenerationMethods: ["generateContent"],
              },
            ],
          });
        }
        if (anthropicKey?.startsWith("claude-") === true) {
          return Response.json({
            data: [
              {
                id: "claude-test",
                display_name: "Claude Test",
                context_window: 16_000,
              },
            ],
          });
        }
        if (bearer?.startsWith("Bearer openrouter-") === true) {
          return Response.json({
            data: [{ id: "gpt-test", name: "GPT Test", context_length: 8192 }],
          });
        }
        return new Response("bad key", { status: 401 });
      }

      if (path.endsWith(":streamGenerateContent")) {
        if (googleKey !== "google-secret") {
          return new Response("bad key", { status: 401 });
        }
        return sse([
          frame({
            candidates: [{ content: { parts: [{ text: "gemini answer" }] } }],
            usageMetadata: { promptTokenCount: 2, candidatesTokenCount: 3 },
          }),
        ]);
      }

      if (path === "/messages") {
        if (anthropicKey !== "claude-secret") {
          return new Response("bad key", { status: 401 });
        }
        return sse([
          frame({
            type: "message_start",
            message: { usage: { input_tokens: 4, output_tokens: 0 } },
          }),
          frame({
            type: "content_block_delta",
            delta: { type: "text_delta", text: "claude answer" },
          }),
          frame({ type: "message_delta", usage: { output_tokens: 2 } }),
        ]);
      }

      if (path === "/chat/completions") {
        if (bearer?.startsWith("Bearer openrouter-") !== true) {
          return new Response("bad key", { status: 401 });
        }
        return sse([
          frame({ choices: [{ delta: { content: "hello" } }] }),
          frame({
            choices: [{ delta: { content: " world" } }],
            usage: { prompt_tokens: 3, completion_tokens: 2 },
          }),
          "data: [DONE]\n\n",
        ]);
      }

      return new Response("not found", { status: 404 });
    },
  });
  return {
    url: `http://127.0.0.1:${server.port}`,
    stop: () => server.stop(true),
  };
}

async function streamWith(remote: RemoteDeps, ref: string): Promise<string> {
  const credential = await remote.credentials.access();
  const model = (await remote.models.list()).find((item) => item.slug === ref);
  assert.ok(model, `missing model ${ref}`);
  const chunks: string[] = [];
  const output = await remote.model.streamTurn({
    history: [{ role: "user", text: "hello" }],
    model: { slug: ref },
    effort: "low",
    summaries: false,
    tools: [],
    instructions: "be brief",
    cacheKey: "verify-connect",
    ...credential,
    signal: new AbortController().signal,
    onDelta: (delta) => {
      if (delta.kind === "text") chunks.push(delta.text);
    },
  });
  assert.equal(output.text, chunks.join(""));
  return output.text;
}

const dataDir = mkdtempSync(join(tmpdir(), "morse-verify-connect-"));
const fake = startFakeProvider();
const baseUrls = {
  google: fake.url,
  openrouter: fake.url,
  claude: fake.url,
};
let manager: ReturnType<typeof createConnectManager> | undefined;

try {
  manager = createConnectManager({ dataDir, baseUrls });
  assert.deepEqual(
    manager.providers().map((provider) => provider.id),
    [
      "chatgpt",
      "google",
      "openrouter",
      "claude",
      "openai",
      "deepseek",
      "mistral",
      "groq",
      "xai",
      "opencode",
    ],
  );

  await manager.addKey({ provider: "google", secret: "google-secret" });
  await manager.addKey({ provider: "openrouter", secret: "openrouter-a" });
  await manager.addKey({
    provider: "openrouter",
    secret: "openrouter-b",
    label: "backup openrouter",
  });
  await manager.addKey({ provider: "claude", secret: "claude-secret" });

  const added = await manager.view();
  assert.equal(added.keys.length, 4);
  assert.ok(added.keys.every((key) => !key.masked.includes("secret")));
  assert.deepEqual(added.models.map((model) => model.ref).sort(), [
    "claude/claude-test",
    "google/gemini-test",
    "openrouter/gpt-test",
  ]);

  await manager.use("openrouter/gpt-test");
  await manager.setEffort("high");
  const remote = manager.remoteDeps();
  assert.ok(remote, "connect selection did not provide remote deps");
  assert.equal(await streamWith(remote, "openrouter/gpt-test"), "hello world");

  await manager.use("google/gemini-test");
  assert.equal(await streamWith(remote, "google/gemini-test"), "gemini answer");

  await manager.use("claude/claude-test");
  assert.equal(await streamWith(remote, "claude/claude-test"), "claude answer");

  const repo = join(dataDir, "repo");
  const decisions = manager.decisionStore();
  decisions.save({
    id: "verify-decision-root",
    scopeKind: "repo",
    scopeValue: repo,
    decision: "Use SQLite for agent decisions",
    rationale: "One database keeps keys, sessions, and decisions together.",
    evidence: "migrations.ts",
    createdAt: "2026-01-01T00:00:00.000Z",
  });
  decisions.save({
    id: "verify-decision-path",
    scopeKind: "path",
    scopeValue: join(repo, "src", "agent.ts"),
    decision: "Link follow-up decisions with edges",
    rationale: "Edges show which choice led to the next one.",
    evidence: "agent_decision_edges",
    createdAt: "2026-01-02T00:00:00.000Z",
  });
  decisions.addEdge({
    parentId: "verify-decision-root",
    childId: "verify-decision-path",
    createdAt: "2026-01-02T00:00:00.000Z",
  });

  manager.close();
  manager = undefined;

  manager = createConnectManager({ dataDir, baseUrls });
  const persisted = await manager.view();
  assert.equal(persisted.backend, "connect");
  assert.equal(persisted.activeModelRef, "claude/claude-test");
  assert.equal(persisted.effort, "high");
  assert.equal(persisted.keys.length, 4);
  assert.equal(persisted.models.length, 3);
  assert.ok(manager.remoteDeps(), "restart lost the connect selection");

  const reopenedDecisions = manager.decisionStore();
  const decisionScope = { kind: "repo" as const, value: repo };
  assert.deepEqual(
    reopenedDecisions.listForScope(decisionScope).map((item) => item.id),
    ["verify-decision-path", "verify-decision-root"],
  );
  assert.equal(reopenedDecisions.listEdgesForScope(decisionScope).length, 1);
  const decisionContext = reopenedDecisions.context({ scope: decisionScope });
  assert.match(decisionContext, /Use SQLite for agent decisions/);
  assert.match(decisionContext, /led to verify-decision-path/);

  const tools = createDecisionTools(reopenedDecisions, {
    sessionId: "verify-tool-session",
    checkpointId: () => "verify-tool-checkpoint",
  });
  const toolCtx = verifyToolContext(repo);
  const toolByName = (name: string) => {
    const tool = tools.find((entry) => entry.name === name);
    assert.ok(tool, `missing decision tool ${name}`);
    return tool;
  };
  const recorded = toolOutput(
    await toolByName("record_decision").execute(
      {
        decision: "Give agents a write path for decisions",
        rationale: "A tool closes the loop between deciding and remembering.",
        evidence: "decision-tools.ts",
        scopeKind: "repo",
        parentId: "verify-decision-root",
        edgeKind: "follows",
      },
      toolCtx,
    ),
  );
  assert.match(recorded, /^Recorded dec_/);
  const recalled = toolOutput(
    await toolByName("recall_decisions").execute(
      { scopeKind: "repo", limit: 20 },
      toolCtx,
    ),
  );
  assert.match(recalled, /Give agents a write path for decisions/);
  assert.match(recalled, /verify-tool-session/);
  const toolRow = reopenedDecisions
    .list({ sessionId: "verify-tool-session" })
    .find((item) => item.decision === "Give agents a write path for decisions");
  assert.ok(toolRow, "decision tool did not persist a row");
  assert.equal(toolRow.checkpointId, "verify-tool-checkpoint");
  assert.equal(
    reopenedDecisions.listEdges("verify-decision-root")[0]?.kind,
    "follows",
  );

  const sessionStore = manager.sessionStore();
  const checkpoint = {
    version: 1 as const,
    id: "verify-session",
    createdAt: new Date().toISOString(),
    history: [{ role: "user" as const, text: "remember me" }],
  };
  await sessionStore.save(checkpoint);
  const restored = await sessionStore.load("verify-session");
  assert.ok(restored, "session checkpoint was not saved");
  assert.deepEqual(restored.history, checkpoint.history);

  await manager.useCodex();
  assert.equal((await manager.view()).backend, "codex");
  assert.equal(manager.remoteDeps(), undefined);

  console.log("connect ok");
} finally {
  manager?.close();
  fake.stop();
  rmSync(dataDir, { recursive: true, force: true });
}
