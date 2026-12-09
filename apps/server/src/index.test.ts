import { afterEach, beforeEach, expect, test } from "bun:test";
import {
  mkdtemp,
  mkdir,
  readFile,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type {
  AccountId,
  Agent,
  KeyId,
  ModelInfo,
  ProviderId,
  RunResult,
  ToolResult,
} from "@morse/core";
import { scriptedProvider } from "@morse/core";
import type { ConnectManager, RemoteDeps } from "@morse/connect";
import { createMorseServer, type MorseServerHandle } from "./index";

let handle: MorseServerHandle;

beforeEach(() => {
  handle = createMorseServer({
    host: "127.0.0.1",
    port: 0,
    apiToken: "test-token",
  });
});

afterEach(async () => {
  await handle.stop();
});

function jsonRequest(
  path: string,
  init: {
    method?: string;
    body?: unknown;
    token?: string | null;
    headers?: Record<string, string>;
  } = {},
): Request {
  const token = init.token === undefined ? "test-token" : init.token;
  const headers: Record<string, string> = { ...init.headers };
  if (token !== null) headers["authorization"] = `Bearer ${token}`;
  if (init.body !== undefined) headers["content-type"] = "application/json";
  return new Request(`http://morse.local${path}`, {
    method: init.method ?? "GET",
    headers,
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
  });
}

test("GET /health answers ok", async () => {
  const response = await handle.handler(jsonRequest("/health"));
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ ok: true });
});

test("unknown routes answer 404", async () => {
  const response = await handle.handler(jsonRequest("/nope"));
  expect(response.status).toBe(404);
});

test("health is public and every other route needs the token", async () => {
  const health = await handle.handler(jsonRequest("/health", { token: null }));
  expect(health.status).toBe(200);

  const paths = [
    "/models",
    "/sessions",
    "/sessions/x",
    "/sessions/x/runs",
    "/nope",
  ];
  for (const path of paths) {
    const response = await handle.handler(jsonRequest(path, { token: null }));
    expect(response.status).toBe(401);
    expect(response.headers.get("www-authenticate")).toBe("Bearer");
  }
});

test("a wrong token is rejected before any session is created", async () => {
  const response = await handle.handler(
    jsonRequest("/sessions", { method: "POST", body: {}, token: "wrong" }),
  );
  expect(response.status).toBe(401);
  expect(handle.sessions.size).toBe(0);
});

test("a generated token is exposed to the operator", async () => {
  const generated = createMorseServer({ host: "127.0.0.1", port: 0 });
  try {
    expect(generated.tokenGenerated).toBe(true);
    expect(generated.apiToken.length).toBeGreaterThan(0);
    const denied = await generated.handler(
      jsonRequest("/sessions", { token: null }),
    );
    expect(denied.status).toBe(401);
  } finally {
    await generated.stop();
  }
});

test("GET /sessions lists created sessions", async () => {
  const empty = await handle.handler(jsonRequest("/sessions"));
  expect(((await empty.json()) as { sessions: unknown[] }).sessions).toEqual(
    [],
  );

  const created = await handle.handler(
    jsonRequest("/sessions", { method: "POST", body: {} }),
  );
  const { id } = (await created.json()) as { id: string };

  const listed = await handle.handler(jsonRequest("/sessions"));
  const body = (await listed.json()) as { sessions: Array<{ id: string }> };
  expect(body.sessions.length).toBe(1);
  expect(body.sessions[0]!.id).toBe(id);
});

test("POST /sessions creates, reads, and deletes a session", async () => {
  const created = await handle.handler(
    jsonRequest("/sessions", {
      method: "POST",
      body: { cwd: "docs", model: "gpt-5.6-luna", effort: "high" },
    }),
  );
  expect(created.status).toBe(201);
  const body = (await created.json()) as {
    id: string;
    cwd: string;
    model: string;
    effort: string;
  };
  expect(handle.sessions.has(body.id)).toBe(true);

  const got = await handle.handler(jsonRequest(`/sessions/${body.id}`));
  expect(got.status).toBe(200);
  expect((await got.json()).id).toBe(body.id);

  const missing = await handle.handler(jsonRequest("/sessions/not-real"));
  expect(missing.status).toBe(404);

  const del = await handle.handler(
    jsonRequest(`/sessions/${body.id}`, { method: "DELETE" }),
  );
  expect(del.status).toBe(204);
});

test("POST /sessions/:id/runs validates the prompt", async () => {
  const created = await handle.handler(
    jsonRequest("/sessions", { method: "POST", body: {} }),
  );
  const createdBody = (await created.json()) as { id: string };
  const missing = await handle.handler(
    jsonRequest("/sessions/not-real/runs", {
      method: "POST",
      body: { prompt: "hi" },
    }),
  );
  expect(missing.status).toBe(404);

  const invalid = await handle.handler(
    jsonRequest(`/sessions/${createdBody.id}/runs`, {
      method: "POST",
      body: {},
    }),
  );
  expect(invalid.status).toBe(400);
});

test("POST /sessions/:id/runs answers SSE for a known session", async () => {
  const created = await handle.handler(
    jsonRequest("/sessions", { method: "POST", body: {} }),
  );
  const { id } = (await created.json()) as { id: string };
  const run = await handle.handler(
    jsonRequest(`/sessions/${id}/runs`, {
      method: "POST",
      body: { prompt: "say hi" },
    }),
  );
  expect(run.status).toBe(200);
  expect(run.headers.get("content-type")).toContain("text/event-stream");
});

test("a second run on a busy session is rejected with 409", async () => {
  const created = await handle.handler(
    jsonRequest("/sessions", { method: "POST", body: {} }),
  );
  const { id } = (await created.json()) as { id: string };

  const result: RunResult = {
    text: "",
    stopReason: "end_turn",
    usage: { inputTokens: 0, outputTokens: 0 },
  };
  const fake: Agent = {
    run: (_prompt, options) =>
      new Promise<RunResult>((resolve) => {
        const signal = options?.signal;
        if (options === undefined || signal === undefined || signal.aborted) {
          resolve(result);
          return;
        }
        signal.addEventListener("abort", () => resolve(result), { once: true });
      }),
    reset: () => {},
    resume: () => {},
    snapshot: () => [],
    checkpoint: async () => null,
    restore: async () => true,
    listCheckpoints: async () => [],
  };
  const entry = handle.sessions.get(id)!;
  handle.sessions.set(id, { ...entry, agent: fake });

  const first = await handle.handler(
    jsonRequest(`/sessions/${id}/runs`, {
      method: "POST",
      body: { prompt: "first" },
    }),
  );
  expect(first.status).toBe(200);

  const second = await handle.handler(
    jsonRequest(`/sessions/${id}/runs`, {
      method: "POST",
      body: { prompt: "second" },
    }),
  );
  expect(second.status).toBe(409);
  expect((await second.json()).error).toContain("already has a run");

  await handle.handler(jsonRequest(`/sessions/${id}`, { method: "DELETE" }));
  await first.text();
});

test("DELETE cancels a run that is still in flight", async () => {
  const created = await handle.handler(
    jsonRequest("/sessions", { method: "POST", body: {} }),
  );
  const { id } = (await created.json()) as { id: string };

  const result: RunResult = {
    text: "",
    stopReason: "end_turn",
    usage: { inputTokens: 0, outputTokens: 0 },
  };
  let aborted = false;
  const fake: Agent = {
    run: (_prompt, options) =>
      new Promise<RunResult>((resolve) => {
        const signal = options?.signal;
        if (options === undefined || signal === undefined || signal.aborted) {
          aborted = true;
          resolve(result);
          return;
        }
        signal.addEventListener(
          "abort",
          () => {
            aborted = true;
            options.onEvent?.({
              type: "run_complete",
              stopReason: "end_turn",
              usage: result.usage,
              durationMs: 0,
              model: "test",
              contextPercent: 0,
            });
            resolve(result);
          },
          { once: true },
        );
      }),
    reset: () => {},
    resume: () => {},
    snapshot: () => [],
    checkpoint: async () => null,
    restore: async () => true,
    listCheckpoints: async () => [],
  };

  const entry = handle.sessions.get(id)!;
  handle.sessions.set(id, { ...entry, agent: fake });

  const run = await handle.handler(
    jsonRequest(`/sessions/${id}/runs`, {
      method: "POST",
      body: { prompt: "wait" },
    }),
  );
  expect(run.status).toBe(200);

  const del = await handle.handler(
    jsonRequest(`/sessions/${id}`, { method: "DELETE" }),
  );
  expect(del.status).toBe(204);

  const frames = await run.text();
  expect(aborted).toBe(true);
  expect(frames).toContain('"type":"run_complete"');
});

test("GET /sessions/:id/events streams run events and closes on delete", async () => {
  const created = await handle.handler(
    jsonRequest("/sessions", { method: "POST", body: {} }),
  );
  const { id } = (await created.json()) as { id: string };

  const missing = await handle.handler(jsonRequest("/sessions/nope/events"));
  expect(missing.status).toBe(404);

  const result: RunResult = {
    text: "",
    stopReason: "end_turn",
    usage: { inputTokens: 0, outputTokens: 0 },
  };
  const fake: Agent = {
    run: async (_prompt, options) => {
      options?.onEvent?.({
        type: "run_complete",
        stopReason: "end_turn",
        usage: result.usage,
        durationMs: 0,
        model: "test",
        contextPercent: 0,
      });
      return result;
    },
    reset: () => {},
    resume: () => {},
    snapshot: () => [],
    checkpoint: async () => null,
    restore: async () => true,
    listCheckpoints: async () => [],
  };
  const entry = handle.sessions.get(id)!;
  handle.sessions.set(id, { ...entry, agent: fake });

  const events = await handle.handler(jsonRequest(`/sessions/${id}/events`));
  expect(events.status).toBe(200);
  expect(events.headers.get("content-type")).toContain("text/event-stream");

  const run = await handle.handler(
    jsonRequest(`/sessions/${id}/runs`, {
      method: "POST",
      body: { prompt: "say hi" },
    }),
  );
  expect(run.status).toBe(200);
  await run.text();

  await handle.handler(jsonRequest(`/sessions/${id}`, { method: "DELETE" }));
  const frames = await Promise.race([
    events.text(),
    Bun.sleep(2000).then(() => {
      throw new Error("events stream did not close on delete");
    }),
  ]);
  expect(frames.startsWith(": connected\n\n")).toBe(true);
  expect(frames).toContain('"type":"run_complete"');
});

test("GET /sessions/:id/events replays buffered events by since and Last-Event-ID", async () => {
  const created = await handle.handler(
    jsonRequest("/sessions", { method: "POST", body: {} }),
  );
  const { id } = (await created.json()) as { id: string };

  const usage = { inputTokens: 0, outputTokens: 0 };
  const fake: Agent = {
    run: async (_prompt, options) => {
      options?.onEvent?.({ type: "assistant_text_delta", text: "a" });
      options?.onEvent?.({ type: "assistant_text_delta", text: "b" });
      options?.onEvent?.({
        type: "run_complete",
        stopReason: "end_turn",
        usage,
        durationMs: 0,
        model: "test",
        contextPercent: 0,
      });
      return { text: "", stopReason: "end_turn", usage };
    },
    reset: () => {},
    resume: () => {},
    snapshot: () => [],
    checkpoint: async () => null,
    restore: async () => true,
    listCheckpoints: async () => [],
  };
  const entry = handle.sessions.get(id)!;
  const liveEntry = { ...entry, agent: fake };
  handle.sessions.set(id, liveEntry);

  const run = await handle.handler(
    jsonRequest(`/sessions/${id}/runs`, {
      method: "POST",
      body: { prompt: "say hi" },
    }),
  );
  await run.text();
  expect(liveEntry.bufferedEvents.map((e) => e.seq)).toEqual([1, 2, 3]);

  async function readFrames(
    response: Response,
    needle: string,
  ): Promise<string> {
    const reader = response.body!.getReader();
    const decoder = new TextDecoder();
    let buf = "";
    const deadline = Date.now() + 3000;
    while (!buf.includes(needle) && Date.now() < deadline) {
      const { done, value } = await reader.read();
      if (done) break;
      buf += decoder.decode(value, { stream: true });
    }
    await reader.cancel().catch(() => {});
    return buf;
  }

  const sinceOne = await handle.handler(
    jsonRequest(`/sessions/${id}/events?since=1`),
  );
  expect(sinceOne.status).toBe(200);
  const replayed = await readFrames(sinceOne, '"type":"run_complete"');
  expect(replayed).toContain("id: 2\n");
  expect(replayed).toContain("id: 3\n");
  expect(replayed).not.toContain("id: 1\n");

  const byHeader = await handle.handler(
    jsonRequest(`/sessions/${id}/events`, {
      headers: { "last-event-id": "2" },
    }),
  );
  const headerReplayed = await readFrames(byHeader, '"type":"run_complete"');
  expect(headerReplayed).toContain("id: 3\n");
  expect(headerReplayed).not.toContain("id: 2\n");

  await handle.handler(jsonRequest(`/sessions/${id}`, { method: "DELETE" }));
});

test("GET /sessions/:id/ws streams buffered events as JSON messages", async () => {
  const base = `http://127.0.0.1:${handle.port}`;
  const auth = { authorization: "Bearer test-token" };
  const created = await fetch(`${base}/sessions`, {
    method: "POST",
    headers: { ...auth, "content-type": "application/json" },
    body: "{}",
  });
  expect(created.status).toBe(201);
  const { id } = (await created.json()) as { id: string };

  const usage = { inputTokens: 0, outputTokens: 0 };
  const fake: Agent = {
    run: async (_prompt, options) => {
      options?.onEvent?.({ type: "assistant_text_delta", text: "a" });
      options?.onEvent?.({ type: "assistant_text_delta", text: "b" });
      options?.onEvent?.({
        type: "run_complete",
        stopReason: "end_turn",
        usage,
        durationMs: 0,
        model: "test",
        contextPercent: 0,
      });
      return { text: "", stopReason: "end_turn", usage };
    },
    reset: () => {},
    resume: () => {},
    snapshot: () => [],
    checkpoint: async () => null,
    restore: async () => true,
    listCheckpoints: async () => [],
  };
  const entry = handle.sessions.get(id)!;
  handle.sessions.set(id, { ...entry, agent: fake });

  const run = await fetch(`${base}/sessions/${id}/runs`, {
    method: "POST",
    headers: { ...auth, "content-type": "application/json" },
    body: JSON.stringify({ prompt: "say hi" }),
  });
  await run.text();

  const messages: string[] = [];
  // Bun's WebSocket client accepts headers at runtime; lib.dom typing does not.
  const socket = new (
    WebSocket as unknown as new (
      url: string,
      options: { headers: Record<string, string> },
    ) => WebSocket
  )(`ws://127.0.0.1:${handle.port}/sessions/${id}/ws?since=1`, {
    headers: { authorization: "Bearer test-token" },
  });
  const received = new Promise<void>((resolve) => {
    socket.addEventListener("message", (event) => {
      messages.push(String(event.data));
      if (messages.length >= 2) resolve();
    });
  });
  await Promise.race([
    received,
    Bun.sleep(3000).then(() => {
      throw new Error("ws replay did not arrive");
    }),
  ]);
  socket.close();

  const frames = messages.map(
    (m) => JSON.parse(m) as { seq: number; event: { type: string } },
  );
  expect(frames.map((f) => f.seq)).toEqual([2, 3]);
  expect(frames.map((f) => f.event.type)).toEqual([
    "assistant_text_delta",
    "run_complete",
  ]);
});

test("session checkpoint endpoints list, save, and restore", async () => {
  const dir = await mkdtemp(join(tmpdir(), "morse-server-checkpoints-"));
  const handle = createMorseServer({
    host: "127.0.0.1",
    port: 0,
    apiToken: "test-token",
    sessionDir: dir,
  });
  try {
    await handle.ready;
    const created = await handle.handler(
      jsonRequest("/sessions", { method: "POST", body: {} }),
    );
    const { id } = (await created.json()) as { id: string };
    const entry = handle.sessions.get(id)!;
    const history: unknown[] = [];
    entry.agent.snapshot = (() => history) as never;
    entry.agent.checkpoint = (async () => {
      const ref = {
        id: `cp-${history.length}`,
        createdAt: new Date().toISOString(),
      };
      history.push({ role: "user", text: `m${history.length}` });
      return ref;
    }) as never;
    entry.agent.listCheckpoints = (async () => [
      { id: "cp-1", createdAt: "2026-11-22T00:00:00.000Z" },
    ]) as never;
    let restored = "";
    entry.agent.restore = (async (checkpointId?: string) => {
      restored = checkpointId ?? "";
      return true;
    }) as never;

    const saved = await handle.handler(
      jsonRequest(`/sessions/${id}/checkpoints`, { method: "POST" }),
    );
    expect(saved.status).toBe(201);
    const listed = await handle.handler(
      jsonRequest(`/sessions/${id}/checkpoints`),
    );
    expect(listed.status).toBe(200);
    const listBody = (await listed.json()) as {
      checkpoints: Array<{ id: string }>;
    };
    expect(listBody.checkpoints[0]?.id).toBe("cp-1");

    const restore = await handle.handler(
      jsonRequest(`/sessions/${id}/checkpoints/cp-1`, { method: "POST" }),
    );
    expect(restore.status).toBe(200);
    expect(restored).toBe("cp-1");
  } finally {
    await handle.stop();
    await rm(dir, { recursive: true, force: true });
  }
});

test("sessions persist to disk and restore on restart", async () => {
  const dir = await mkdtemp(join(tmpdir(), "morse-server-sessions-"));
  const first = createMorseServer({
    host: "127.0.0.1",
    port: 0,
    apiToken: "test-token",
    sessionDir: dir,
  });
  try {
    const created = await first.handler(
      jsonRequest("/sessions", { method: "POST", body: { model: "m1" } }),
    );
    expect(created.status).toBe(201);
    const { id } = (await created.json()) as { id: string };
    await writeFile(
      join(dir, `${id}.json`),
      JSON.stringify({
        version: 1,
        createdAt: new Date().toISOString(),
        cwd: process.cwd(),
        model: "m1",
        history: [{ role: "user", text: "hello" }],
      }),
    );

    await first.stop();
    const second = createMorseServer({
      host: "127.0.0.1",
      port: 0,
      apiToken: "test-token",
      sessionDir: dir,
    });
    try {
      await second.ready;
      const listed = await second.handler(jsonRequest("/sessions"));
      const body = (await listed.json()) as { sessions: Array<{ id: string }> };
      expect(body.sessions.some((s) => s.id === id)).toBe(true);
    } finally {
      await second.stop();
    }
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("a restarted server restores conversation history", async () => {
  const dir = await mkdtemp(join(tmpdir(), "morse-server-history-"));
  const first = createMorseServer({
    host: "127.0.0.1",
    port: 0,
    apiToken: "test-token",
    sessionDir: dir,
  });
  try {
    const created = await first.handler(
      jsonRequest("/sessions", { method: "POST", body: { model: "m1" } }),
    );
    const { id } = (await created.json()) as { id: string };
    await writeFile(
      join(dir, `${id}.json`),
      JSON.stringify({
        version: 1,
        id,
        createdAt: new Date().toISOString(),
        cwd: process.cwd(),
        model: "m1",
        history: [{ role: "user", text: "hello" }],
      }),
    );
    await first.stop();

    const second = createMorseServer({
      host: "127.0.0.1",
      port: 0,
      apiToken: "test-token",
      sessionDir: dir,
    });
    try {
      await second.ready;
      expect(second.sessions.get(id)?.agent.snapshot()).toEqual([
        { role: "user", text: "hello" },
      ]);
    } finally {
      await second.stop();
    }
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("deleting a session survives a restart", async () => {
  const dir = await mkdtemp(join(tmpdir(), "morse-server-delete-"));
  const first = createMorseServer({
    host: "127.0.0.1",
    port: 0,
    apiToken: "test-token",
    sessionDir: dir,
  });
  try {
    const created = await first.handler(
      jsonRequest("/sessions", { method: "POST" }),
    );
    const { id } = (await created.json()) as { id: string };
    const deleted = await first.handler(
      jsonRequest(`/sessions/${id}`, { method: "DELETE" }),
    );
    expect(deleted.status).toBe(204);
    await first.stop();

    const second = createMorseServer({
      host: "127.0.0.1",
      port: 0,
      apiToken: "test-token",
      sessionDir: dir,
    });
    try {
      await second.ready;
      const response = await second.handler(jsonRequest("/sessions"));
      const body = (await response.json()) as {
        sessions: Array<{ id: string }>;
      };
      expect(body.sessions.some((session) => session.id === id)).toBe(false);
    } finally {
      await second.stop();
    }
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("POST /sessions refuses a cwd outside the server root", async () => {
  const root = await mkdtemp(join(tmpdir(), "morse-server-root-"));
  const outside = await mkdtemp(join(tmpdir(), "morse-server-outside-"));
  const inside = join(root, "inside");
  await mkdir(inside);
  const escape = join(root, "escape");
  await symlink(
    outside,
    escape,
    process.platform === "win32" ? "junction" : "dir",
  );
  const scoped = createMorseServer({
    host: "127.0.0.1",
    port: 0,
    cwd: root,
    apiToken: "test-token",
  });
  try {
    const create = (cwd: string): Promise<Response> =>
      scoped.handler(
        jsonRequest("/sessions", { method: "POST", body: { cwd } }),
      );

    const valid = await create("inside");
    expect(valid.status).toBe(201);
    expect(((await valid.json()) as { cwd: string }).cwd).toBe(inside);

    expect((await create("..")).status).toBe(400);
    expect((await create(outside)).status).toBe(400);
    expect((await create(escape)).status).toBe(400);
    expect((await create(join(root, "missing"))).status).toBe(400);
    expect(scoped.sessions.size).toBe(1);
  } finally {
    await scoped.stop();
    await rm(root, { recursive: true, force: true });
    await rm(outside, { recursive: true, force: true });
  }
});

test("a connect manager supplies the server model, credentials, and models", async () => {
  const model: ModelInfo = {
    slug: "connect-model",
    displayName: "Connect Model",
    contextWindow: 8192,
    autoCompactTokenLimit: null,
    baseInstructions: "",
    reasoningLevels: ["high"],
    priority: 1,
    supportedInApi: true,
  };
  const credential = {
    bearer: "connect-token",
    account: "acct-connect" as AccountId,
    providerId: "provider-connect" as ProviderId,
    keyId: "key-connect" as KeyId,
  };
  const seen = {
    access: 0,
    streamTurn: 0,
    list: 0,
    bearer: "",
    providerId: "",
    keyId: "",
    modelSlug: "",
  };
  const remote: RemoteDeps = {
    model: {
      async streamTurn(request) {
        seen.streamTurn += 1;
        seen.bearer = request.bearer;
        seen.providerId = String(request.providerId ?? "");
        seen.keyId = String(request.keyId ?? "");
        seen.modelSlug = request.model.slug;
        request.onDelta({ kind: "text", text: "from connect" });
        return {
          text: "from connect",
          calls: [],
          continuation: [],
          usage: { inputTokens: 2, outputTokens: 3 },
        };
      },
    },
    credentials: {
      async access() {
        seen.access += 1;
        return credential;
      },
      async invalidate() {
        throw new Error("connect credentials should not be invalidated");
      },
    },
    models: {
      async list() {
        seen.list += 1;
        return [model];
      },
    },
  };
  const connect = { remoteDeps: () => remote } as ConnectManager;
  const server = createMorseServer({
    host: "127.0.0.1",
    port: 0,
    apiToken: "test-token",
    connect,
  });
  try {
    const models = await server.handler(jsonRequest("/models"));
    expect(models.status).toBe(200);
    expect(await models.json()).toEqual({ models: [model] });
    expect(seen.list).toBe(1);

    const created = await server.handler(
      jsonRequest("/sessions", {
        method: "POST",
        body: { model: "connect-model" },
      }),
    );
    const { id } = (await created.json()) as { id: string };
    const run = await server.handler(
      jsonRequest(`/sessions/${id}/runs`, {
        method: "POST",
        body: { prompt: "say hi" },
      }),
    );
    expect(run.status).toBe(200);
    expect(await run.text()).toContain('"text":"from connect"');

    expect(seen.streamTurn).toBe(1);
    expect(seen.access).toBe(1);
    expect(seen.bearer).toBe("connect-token");
    expect(seen.providerId).toBe("provider-connect");
    expect(seen.keyId).toBe("key-connect");
    expect(seen.modelSlug).toBe("connect-model");
  } finally {
    await server.stop();
  }
});

test("session agent gate denies edit before a read and allows after", async () => {
  const dir = await mkdtemp(join(tmpdir(), "morse-server-gate-"));
  const targetPath = join(dir, "target.txt");
  await writeFile(targetPath, "before\n");
  // Relative paths on purpose. The model normally names files
  // relative to the session cwd. The gate must resolve those to the
  // absolute receipts the read tool records.
  const editCall = (id: string) => ({
    id,
    name: "edit",
    args: {
      path: "target.txt",
      edits: [{ oldString: "before", newString: "after" }],
    },
  });
  const provider = scriptedProvider([
    { calls: [editCall("edit-1")] },
    { calls: [{ id: "read-1", name: "read", args: { path: "target.txt" } }] },
    { calls: [editCall("edit-2")] },
    { text: "done" },
  ]);
  const model: ModelInfo = {
    slug: "gate-model",
    displayName: "Gate Model",
    contextWindow: 8192,
    autoCompactTokenLimit: null,
    baseInstructions: "",
    reasoningLevels: ["high"],
    priority: 1,
    supportedInApi: true,
  };
  const credential = {
    bearer: "gate-token",
    account: "acct-gate" as AccountId,
    providerId: "provider-gate" as ProviderId,
    keyId: "key-gate" as KeyId,
  };
  const remote: RemoteDeps = {
    model: provider,
    credentials: {
      async access() {
        return credential;
      },
      async invalidate() {
        throw new Error("gate credentials should not be invalidated");
      },
    },
    models: {
      async list() {
        return [model];
      },
    },
  };
  const connect = { remoteDeps: () => remote } as ConnectManager;
  const server = createMorseServer({
    host: "127.0.0.1",
    port: 0,
    apiToken: "test-token",
    cwd: dir,
    connect,
  });
  try {
    await server.ready;
    const created = await server.handler(
      jsonRequest("/sessions", {
        method: "POST",
        body: { model: "gate-model" },
      }),
    );
    expect(created.status).toBe(201);
    const { id } = (await created.json()) as { id: string };
    const agent = server.sessions.get(id)!.agent;

    const results: ToolResult[] = [];
    await agent.run("edit the file", {
      onEvent: (event) => {
        if (event.type === "tool_result") results.push(event.result);
      },
    });

    expect(results).toHaveLength(3);
    const denied = results[0]!;
    expect(denied.ok).toBe(false);
    if (!denied.ok) {
      expect(denied.error).toContain("denied by policy");
      expect(denied.error).toContain("fresh-read-receipt:");
    }
    expect(results[1]!.ok).toBe(true);
    expect(results[2]!.ok).toBe(true);
    expect(await readFile(targetPath, "utf8")).toBe("after\n");
  } finally {
    await server.stop();
    await rm(dir, { recursive: true, force: true });
  }
});
