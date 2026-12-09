import { afterEach, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { KeyId, TurnRequest } from "@morse/core";
import { createConnectManager } from "../index";
import type { StableRoute } from "../model-adapter";
import type { RemoteDeps } from "../types";

type SeenRequest = {
  readonly path: string;
  readonly authorization: string | null;
  readonly xApiKey: string | null;
  readonly xGoogApiKey: string | null;
  readonly body: string;
};

type Fake = {
  readonly url: string;
  readonly seen: SeenRequest[];
  stop(): void;
};

function sse(lines: readonly string[]): Response {
  return new Response(lines.join(""), {
    headers: { "content-type": "text/event-stream" },
  });
}

function frame(value: unknown): string {
  return `data: ${JSON.stringify(value)}\n\n`;
}

function url(server: ReturnType<typeof Bun.serve>): string {
  return `http://127.0.0.1:${server.port}`;
}

type CatalogEntry = { id: string; name: string; context_length: number };

const DEFAULT_CATALOG: readonly CatalogEntry[] = [
  { id: "gpt-test", name: "GPT Test", context_length: 8192 },
];

function startOpenAiFake(
  chatSecret = "openrouter-a",
  catalogSecret?: string,
  catalog: readonly CatalogEntry[] = DEFAULT_CATALOG,
): Fake {
  const seen: SeenRequest[] = [];
  const server = Bun.serve({
    port: 0,
    hostname: "127.0.0.1",
    async fetch(request) {
      const parsed = new URL(request.url);
      seen.push({
        path: parsed.pathname,
        authorization: request.headers.get("authorization"),
        xApiKey: request.headers.get("x-api-key"),
        xGoogApiKey: request.headers.get("x-goog-api-key"),
        body: request.method === "POST" ? await request.text() : "",
      });
      if (parsed.pathname === "/models") {
        if (
          catalogSecret !== undefined &&
          request.headers.get("authorization") !== `Bearer ${catalogSecret}`
        ) {
          return new Response("bad key", { status: 401 });
        }
        return Response.json({ data: catalog });
      }
      if (parsed.pathname === "/chat/completions") {
        if (request.headers.get("authorization") !== `Bearer ${chatSecret}`) {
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
  return { url: url(server), seen, stop: () => server.stop(true) };
}

function startAnthropicFake(): Fake {
  const seen: SeenRequest[] = [];
  const server = Bun.serve({
    port: 0,
    hostname: "127.0.0.1",
    async fetch(request) {
      const parsed = new URL(request.url);
      seen.push({
        path: parsed.pathname,
        authorization: request.headers.get("authorization"),
        xApiKey: request.headers.get("x-api-key"),
        xGoogApiKey: request.headers.get("x-goog-api-key"),
        body: request.method === "POST" ? await request.text() : "",
      });
      if (parsed.pathname === "/models") {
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
      if (parsed.pathname === "/messages") {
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
      return new Response("not found", { status: 404 });
    },
  });
  return { url: url(server), seen, stop: () => server.stop(true) };
}

function startGeminiFake(): Fake {
  const seen: SeenRequest[] = [];
  const server = Bun.serve({
    port: 0,
    hostname: "127.0.0.1",
    async fetch(request) {
      const parsed = new URL(request.url);
      seen.push({
        path: parsed.pathname,
        authorization: request.headers.get("authorization"),
        xApiKey: request.headers.get("x-api-key"),
        xGoogApiKey: request.headers.get("x-goog-api-key"),
        body: request.method === "POST" ? await request.text() : "",
      });
      if (parsed.pathname === "/models") {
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
      if (parsed.pathname.endsWith(":streamGenerateContent")) {
        return sse([
          frame({
            candidates: [{ content: { parts: [{ text: "gemini answer" }] } }],
            usageMetadata: { promptTokenCount: 2, candidatesTokenCount: 3 },
          }),
        ]);
      }
      return new Response("not found", { status: 404 });
    },
  });
  return { url: url(server), seen, stop: () => server.stop(true) };
}

const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0))
    rmSync(dir, { recursive: true, force: true });
});

function tempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), "morse-connect-"));
  dirs.push(dir);
  return dir;
}

async function streamWith(
  remote: RemoteDeps,
  ref: string,
): Promise<{ text: string; deltas: string[]; usage: unknown }> {
  const credential = await remote.credentials.access();
  const model = (await remote.models.list()).find((item) => item.slug === ref);
  if (model === undefined) throw new Error(`missing model ${ref}`);
  const deltas: string[] = [];
  const request: TurnRequest = {
    history: [{ role: "user", text: "hello" }],
    model: { slug: ref },
    effort: "low",
    summaries: false,
    tools: [],
    instructions: "be brief",
    cacheKey: "test",
    ...credential,
    signal: new AbortController().signal,
    onDelta: (delta) => {
      if (delta.kind === "text") deltas.push(delta.text);
    },
  };
  const output = await remote.model.streamTurn(request);
  return { text: output.text, deltas, usage: output.usage };
}

test("stores many provider keys, fetches models, and survives a restart", async () => {
  const dataDir = tempDir();
  const openRouter = startOpenAiFake();
  const claude = startAnthropicFake();
  const gemini = startGeminiFake();
  let manager: ReturnType<typeof createConnectManager> | undefined;
  let restarted: ReturnType<typeof createConnectManager> | undefined;
  try {
    manager = createConnectManager({
      dataDir,
      baseUrls: {
        openrouter: openRouter.url,
        claude: claude.url,
        google: gemini.url,
      },
    });
    expect(manager.providers().map((provider) => provider.id)).toEqual([
      "chatgpt",
      "google",
      "openrouter",
      "claude",
      "openai",
      "deepseek",
      "mistral",
      "groq",
      "xai",
    ]);

    await manager.addKey({ provider: "google", secret: "gemini-secret" });
    await manager.addKey({ provider: "openrouter", secret: "openrouter-a" });
    await manager.addKey({ provider: "claude", secret: "claude-secret" });

    const added = await manager.view();
    expect(added.keys).toHaveLength(3);
    expect(added.models.map((model) => model.ref)).toEqual([
      "google/gemini-test",
      "openrouter/gpt-test",
      "claude/claude-test",
    ]);
    expect(added.keys.every((key) => !key.masked.includes("secret"))).toBe(
      true,
    );

    await manager.use("openrouter/gpt-test");
    manager.close();
    manager = undefined;

    restarted = createConnectManager({
      dataDir,
      baseUrls: {
        openrouter: openRouter.url,
        claude: claude.url,
        google: gemini.url,
      },
    });
    const view = await restarted.view();
    expect(view.backend).toBe("connect");
    expect(view.activeModelRef).toBe("openrouter/gpt-test");

    const remote = restarted.remoteDeps();
    expect(remote).toBeDefined();
    const result = await streamWith(
      remote as RemoteDeps,
      "openrouter/gpt-test",
    );
    expect(result.text).toBe("hello world");
    expect(result.deltas).toEqual(["hello", " world"]);
    expect(result.usage).toEqual({ inputTokens: 3, outputTokens: 2 });
    expect(
      openRouter.seen.some(
        (item) => item.authorization === "Bearer openrouter-a",
      ),
    ).toBe(true);
    expect(
      gemini.seen.some((item) => item.xGoogApiKey === "gemini-secret"),
    ).toBe(true);
    await restarted.use("claude/claude-test");
    const claudeResult = await streamWith(
      remote as RemoteDeps,
      "claude/claude-test",
    );
    expect(claudeResult.text).toBe("claude answer");
    expect(
      claude.seen.some(
        (item) => item.xApiKey === "claude-secret" && item.path === "/messages",
      ),
    ).toBe(true);
  } finally {
    manager?.close();
    restarted?.close();
    openRouter.stop();
    claude.stop();
    gemini.stop();
  }
});

test("manager.sessionStore round-trips checkpoints and prunes newest-first", async () => {
  const dataDir = tempDir();
  const older = {
    version: 1 as const,
    id: "session-1",
    createdAt: "2026-01-01T00:00:00.000Z",
    history: [{ role: "user" as const, text: "hello" }],
  };
  const newer = {
    version: 1 as const,
    id: "session-2",
    createdAt: "2026-01-02T00:00:00.000Z",
    history: [{ role: "user" as const, text: "second" }],
    cwd: "C:\\morse",
    model: "claude/claude-test",
    effort: "high",
  };
  const manager = createConnectManager({ dataDir });
  try {
    const store = manager.sessionStore();
    await store.save(older);
    await store.save(newer);
    expect(((await store.list?.()) ?? []).map((ref) => ref.id)).toEqual([
      "session-2",
      "session-1",
    ]);
    expect((await store.load("session-2"))?.history).toEqual([
      { role: "user", text: "second" },
    ]);
    expect((await store.load("session-2"))?.cwd).toBe("C:\\morse");
    expect((await store.load("session-2"))?.model).toBe("claude/claude-test");
    expect((await store.load("session-2"))?.effort).toBe("high");
    expect((await store.prune?.(1)) ?? 0).toBe(1);
    expect(await store.load("session-1")).toBeNull();
    expect(await store.load("session-2")).not.toBeNull();
  } finally {
    manager.close();
  }
});

test("decision store keeps scoped decisions and edges across a restart", async () => {
  const dataDir = tempDir();
  const repo = join(dataDir, "repo");
  const nested = join(repo, "src", "agent.ts");
  const other = join(dataDir, "other");
  let manager: ReturnType<typeof createConnectManager> | undefined;

  try {
    manager = createConnectManager({ dataDir });
    const store = manager.decisionStore();
    store.save({
      id: "d-parent",
      scopeKind: "repo",
      scopeValue: repo,
      decision: "Use SQLite for agent decisions",
      rationale: "One database keeps keys, sessions, and decisions together.",
      evidence: "migrations.ts",
      createdAt: "2026-01-01T00:00:00.000Z",
    });
    store.save({
      id: "d-child",
      scopeKind: "path",
      scopeValue: nested,
      decision: "Link follow-up decisions with edges",
      rationale: "Edges show which choice led to the next one.",
      evidence: "agent_decision_edges",
      createdAt: "2026-01-02T00:00:00.000Z",
    });
    store.save({
      id: "d-other",
      scopeKind: "repo",
      scopeValue: other,
      decision: "Unrelated repo decision",
      rationale: "This repo must not see it.",
      evidence: "other",
      createdAt: "2026-01-03T00:00:00.000Z",
    });
    store.addEdge({
      parentId: "d-parent",
      childId: "d-child",
      createdAt: "2026-01-02T00:00:00.000Z",
    });
    store.addEdge({
      parentId: "d-parent",
      childId: "d-child",
      createdAt: "2026-01-02T00:00:00.000Z",
    });

    const scope = { kind: "repo" as const, value: repo };
    expect(store.listForScope(scope).map((item) => item.id)).toEqual([
      "d-child",
      "d-parent",
    ]);
    expect(store.listEdgesForScope(scope).map((edge) => edge.childId)).toEqual([
      "d-child",
    ]);
    expect(store.listEdges("d-parent")).toHaveLength(1);

    const context = store.context({ scope });
    expect(context).toContain("Use SQLite for agent decisions");
    expect(context).toContain("Link follow-up decisions with edges");
    expect(context).toContain("led to d-child");
    expect(context).not.toContain("Unrelated repo decision");

    manager.close();
    manager = undefined;
    manager = createConnectManager({ dataDir });
    const reopened = manager.decisionStore();
    expect(reopened.listForScope(scope).map((item) => item.id)).toEqual([
      "d-child",
      "d-parent",
    ]);
    expect(reopened.listEdgesForScope(scope)).toHaveLength(1);
    expect(reopened.context({ scope })).toContain("led to d-child");
  } finally {
    manager?.close();
  }
});

test("auth failure fails a key over to the next healthy key", async () => {
  const dataDir = tempDir();
  const openRouter = startOpenAiFake("openrouter-b");
  let manager: ReturnType<typeof createConnectManager> | undefined;
  try {
    manager = createConnectManager({
      dataDir,
      baseUrls: { openrouter: openRouter.url },
    });
    const added = await manager.addKey({
      provider: "openrouter",
      secret: "openrouter-a",
      label: "bad key",
    });
    await manager.addKey({
      provider: "openrouter",
      secret: "openrouter-b",
      label: "good key",
    });
    const badId = added.keys.find((key) => key.label === "bad key")?.id as
      KeyId | undefined;
    expect(badId).toBeString();
    if (badId === undefined) throw new Error("bad key was not stored");

    await manager.use("openrouter/gpt-test");
    await manager.selectKey(badId);

    const remote = manager.remoteDeps() as RemoteDeps;
    const first = await remote.credentials.access();
    expect(first.keyId).toBe(badId);
    const firstBody = await streamWith(remote, "openrouter/gpt-test").catch(
      (cause: unknown) => cause,
    );
    expect(firstBody).toBeInstanceOf(Error);

    await remote.credentials.invalidate();
    const second = await remote.credentials.access();
    expect(second.keyId).not.toBe(first.keyId);
    const result = await streamWith(remote, "openrouter/gpt-test");
    expect(result.text).toBe("hello world");
  } finally {
    manager?.close();
    openRouter.stop();
  }
});

test("credential refs export without secret material and validate on import", async () => {
  const dataDir = tempDir();
  const openRouter = startOpenAiFake("openrouter-key", "openrouter-key");
  let manager: ReturnType<typeof createConnectManager> | undefined;
  try {
    manager = createConnectManager({
      dataDir,
      baseUrls: { openrouter: openRouter.url },
    });
    const view = await manager.addKey({
      provider: "openrouter",
      secret: "openrouter-key",
      label: "portable",
    });
    const keyId = view.keys[0]!.id;
    const ref = await manager.exportCredentialRef(keyId);
    expect(ref.kind).toBe("connect-key-ref");
    expect(ref.keyId).toBe(keyId);
    expect(JSON.stringify(ref)).not.toContain("openrouter-key");
    await expect(manager.importCredentialRef(ref)).resolves.toBeDefined();
    await expect(
      manager.importCredentialRef({ ...ref, keyId: "key_missing" }),
    ).rejects.toThrow();
  } finally {
    manager?.close();
    openRouter.stop();
  }
});

test("shadow routing records the candidate pick while the real route runs", async () => {
  const dataDir = tempDir();
  const openRouter = startOpenAiFake();
  let manager: ReturnType<typeof createConnectManager> | undefined;
  try {
    let candidateRoute: StableRoute | null = null;
    manager = createConnectManager({
      dataDir,
      baseUrls: { openrouter: openRouter.url },
      shadow: { enabled: true, candidate: () => candidateRoute },
    });
    await manager.addKey({ provider: "openrouter", secret: "openrouter-a" });
    await manager.use("openrouter/gpt-test");
    candidateRoute = {
      definition: manager.definitionFor("claude"),
      model: {
        externalId: "claude-test",
        displayName: "Claude Test",
        contextWindow: 16_000,
        reasoningLevels: [],
        priority: 0,
        supportedInApi: true,
      },
      externalId: "claude-test",
      secret: "shadow-secret",
    };

    const provider = manager.stableProvider();
    expect(provider.shadowPicks).toBeDefined();

    const remote = manager.remoteDeps() as RemoteDeps;
    const credential = await remote.credentials.access();
    const deltas: string[] = [];
    const request: TurnRequest = {
      history: [{ role: "user", text: "hello" }],
      model: { slug: "openrouter/gpt-test" },
      effort: "low",
      summaries: false,
      tools: [],
      instructions: "be brief",
      cacheKey: "test",
      ...credential,
      signal: new AbortController().signal,
      onDelta: (delta) => {
        if (delta.kind === "text") deltas.push(delta.text);
      },
    };
    const output = await provider.streamTurn(request);
    expect(output.text).toBe("hello world");
    expect(deltas).toEqual(["hello", " world"]);

    const picks = provider.shadowPicks?.() ?? [];
    expect(picks).toHaveLength(1);
    expect(picks[0]?.candidate).toEqual({
      provider: "claude",
      model: "claude-test",
    });
    expect(picks[0]?.executed).toEqual({
      provider: "openrouter",
      model: "gpt-test",
    });
    expect(
      openRouter.seen.some(
        (item) =>
          item.path === "/chat/completions" &&
          item.authorization === "Bearer openrouter-a",
      ),
    ).toBe(true);
  } finally {
    manager?.close();
    openRouter.stop();
  }
});

test("a rejected API key does not leave a usable model", async () => {
  const dataDir = tempDir();
  const openRouter = startOpenAiFake(
    "only-this-key-works",
    "only-this-key-works",
  );
  let manager: ReturnType<typeof createConnectManager> | undefined;
  try {
    manager = createConnectManager({
      dataDir,
      baseUrls: { openrouter: openRouter.url },
    });
    await expect(
      manager.addKey({ provider: "openrouter", secret: "wrong-key" }),
    ).rejects.toThrow();
    const view = await manager.view();
    expect(view.models).toHaveLength(0);
  } finally {
    manager?.close();
    openRouter.stop();
  }
});
