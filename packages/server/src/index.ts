import { timingSafeEqual } from "node:crypto";
import { mkdir, readdir, realpath, stat } from "node:fs/promises";
import { join, resolve } from "node:path";
import {
  createAgent,
  createCoreRuntime,
  resolveInside,
  type Agent,
  type AgentEvent,
  type SessionCheckpoint,
  type SessionStore,
} from "@morse/core";
import {
  createTokenSource,
  defaultAuthFile,
  fetchModels,
  requestTurn,
} from "@morse/adapters-codex";
import {
  createFileSessionStore,
  nodeFileSystem,
  resolveShell,
  spawnCommandRunner,
} from "@morse/adapters-local";

export type ServerOptions = {
  host?: string;
  port?: number;
  cwd?: string;
  authFile?: string;
  baseUrl?: string;
  apiToken?: string;
  sessionDir?: string;
  approve?: (request: { command: string; cwd: string }) => Promise<boolean>;
};

export type EventSubscriber = {
  readonly send: (event: AgentEvent) => void;
  readonly close: () => void;
};

export type SessionEntry = {
  readonly id: string;
  readonly cwd: string;
  readonly model: string | undefined;
  readonly effort: string | undefined;
  readonly agent: Agent;
  readonly runs: Set<AbortController>;
  readonly subscribers: Set<EventSubscriber>;
};

export type MorseServerHandle = {
  readonly host: string;
  readonly port: number;
  readonly apiToken: string;
  readonly tokenGenerated: boolean;
  readonly ready: Promise<void>;
  readonly stop: () => Promise<void>;
  readonly sessions: Map<string, SessionEntry>;
  readonly handler: (request: Request) => Promise<Response>;
};

const RUN_PATH = /^\/sessions\/([^/]+)\/runs$/;
const EVENTS_PATH = /^\/sessions\/([^/]+)\/events$/;
const SESSION_PATH = /^\/sessions\/([^/]+)$/;

export function createMorseServer(
  options: ServerOptions = {},
): MorseServerHandle {
  const host = options.host ?? process.env["MORSE_HOST"] ?? "127.0.0.1";
  const port = options.port ?? Number(process.env["MORSE_PORT"] ?? 4123);
  const root = resolve(options.cwd ?? process.cwd());
  const authFile = options.authFile ?? defaultAuthFile();
  const baseUrl = options.baseUrl;
  const providedToken = options.apiToken ?? process.env["MORSE_API_TOKEN"];
  const tokenGenerated =
    providedToken === undefined || providedToken.trim() === "";
  const apiToken = tokenGenerated ? crypto.randomUUID() : providedToken;
  const sessionDir = options.sessionDir
    ? resolve(options.sessionDir)
    : process.env["MORSE_SESSION_DIR"]
      ? resolve(process.env["MORSE_SESSION_DIR"]!)
      : undefined;
  const approve = options.approve ?? (async () => false);
  const runtime = createCoreRuntime();
  const credentials = createTokenSource(authFile);
  const sessions = new Map<string, SessionEntry>();

  async function restoreSessions(): Promise<void> {
    if (sessionDir === undefined) return;
    let names: string[];
    try {
      names = await readdir(sessionDir);
    } catch {
      return;
    }
    for (const name of names) {
      if (!name.endsWith(".json")) continue;
      const id = name.slice(0, -".json".length);
      const store = createFileSessionStore(join(sessionDir, name));
      const checkpoint = (await store.load()) as SessionCheckpoint | null;
      if (checkpoint === null) continue;
      const cwd = typeof checkpoint.cwd === "string" ? checkpoint.cwd : root;
      const directory = await sessionDirectory(cwd);
      if (!directory.ok) continue;
      const entry: SessionEntry = {
        id,
        cwd: directory.path,
        model: checkpoint.model,
        effort: checkpoint.effort,
        agent: buildAgent({
          id,
          cwd: directory.path,
          model: checkpoint.model,
          effort: checkpoint.effort,
        }),
        runs: new Set(),
        subscribers: new Set(),
      };
      sessions.set(id, entry);
    }
  }

  const ready = restoreSessions();

  async function sessionDirectory(
    requested: unknown,
  ): Promise<{ ok: true; path: string } | { ok: false; error: string }> {
    if (requested === undefined) return { ok: true, path: root };
    if (typeof requested !== "string" || requested.trim() === "") {
      return { ok: false, error: "cwd must be a non-empty string" };
    }
    const inside = await resolveInside(root, requested);
    if (!inside.ok) return inside;
    try {
      const real = await realpath(inside.path);
      if (!(await stat(real)).isDirectory()) {
        return { ok: false, error: `${requested} is not a directory` };
      }
      return { ok: true, path: inside.path };
    } catch (cause) {
      return {
        ok: false,
        error: `cannot open working directory ${requested}: ${cause instanceof Error ? cause.message : String(cause)}`,
      };
    }
  }

  function sessionStorePath(id: string): string | undefined {
    if (sessionDir === undefined) return undefined;
    return join(sessionDir, `${id}.json`);
  }

  function buildAgent(entry: {
    id: string;
    cwd: string;
    model: string | undefined;
    effort: string | undefined;
  }): Agent {
    const storePath = sessionStorePath(entry.id);
    const baseStore = storePath ? createFileSessionStore(storePath) : undefined;
    const sessionStore: SessionStore | undefined = baseStore
      ? {
          async save(checkpoint) {
            return baseStore.save({
              ...checkpoint,
              cwd: entry.cwd,
              model: entry.model,
              effort: entry.effort,
            });
          },
          load: (id?: string) => baseStore.load(id),
          list: () => baseStore.list?.() ?? Promise.resolve([]),
          prune: (keep?: number) =>
            baseStore.prune?.(keep) ?? Promise.resolve(0),
        }
      : undefined;
    return createAgent({
      cwd: entry.cwd,
      model: entry.model,
      reasoning: entry.effort ? { effort: entry.effort } : undefined,
      deps: {
        model: {
          streamTurn: (request) => requestTurn({ ...request, baseUrl }),
        },
        credentials,
        models: { list: () => fetchModels(credentials, baseUrl) },
        fs: nodeFileSystem(),
        shell: spawnCommandRunner(),
        shellKind: resolveShell(),
        approval: {
          approve: (request) =>
            approve({
              command: request.command,
              cwd: request.cwd || entry.cwd,
            }),
        },
        tools: runtime.tools,
        instructions: runtime.instructions,
        sessionStore,
      },
    });
  }

  function safeEqual(left: string, right: string): boolean {
    const a = Buffer.from(left, "utf8");
    const b = Buffer.from(right, "utf8");
    if (a.length !== b.length) return false;
    return timingSafeEqual(a, b);
  }

  function authorized(request: Request): boolean {
    const header = request.headers.get("authorization") ?? "";
    const match = /^Bearer\s+(.+)$/i.exec(header);
    return match !== null && safeEqual(match[1]!, apiToken);
  }

  function sessionResponse(entry: SessionEntry): Response {
    return Response.json({
      id: entry.id,
      cwd: entry.cwd,
      model: entry.model,
      effort: entry.effort,
    });
  }

  function runStream(
    entry: SessionEntry,
    prompt: string,
    signal: AbortSignal,
  ): Response {
    const encoder = new TextEncoder();
    const stream = new ReadableStream<Uint8Array>({
      async start(controller) {
        const enqueue = (event: AgentEvent): void => {
          controller.enqueue(
            encoder.encode(`data: ${JSON.stringify(event)}\n\n`),
          );
          for (const subscriber of entry.subscribers) subscriber.send(event);
        };
        const abort = new AbortController();
        entry.runs.add(abort);
        const onAbort = (): void => abort.abort();
        if (signal.aborted) abort.abort();
        else signal.addEventListener("abort", onAbort);
        try {
          await entry.agent.run(prompt, {
            signal: abort.signal,
            onEvent: enqueue,
          });
          controller.close();
        } catch (error) {
          controller.error(error);
        } finally {
          signal.removeEventListener("abort", onAbort);
          entry.runs.delete(abort);
        }
      },
    });
    return new Response(stream, {
      status: 200,
      headers: {
        "content-type": "text/event-stream; charset=utf-8",
        "cache-control": "no-cache",
        "x-accel-buffering": "no",
      },
    });
  }

  function eventStream(entry: SessionEntry, signal: AbortSignal): Response {
    const encoder = new TextEncoder();
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(encoder.encode(": connected\n\n"));
        let closed = false;
        const close = (): void => {
          if (closed) return;
          closed = true;
          entry.subscribers.delete(subscriber);
          signal.removeEventListener("abort", close);
          try {
            controller.close();
          } catch {
            return;
          }
        };
        const subscriber: EventSubscriber = {
          send: (event) => {
            if (closed) return;
            try {
              controller.enqueue(
                encoder.encode(`data: ${JSON.stringify(event)}\n\n`),
              );
            } catch {
              close();
            }
          },
          close,
        };
        entry.subscribers.add(subscriber);
        if (signal.aborted) close();
        else signal.addEventListener("abort", close, { once: true });
      },
    });
    return new Response(stream, {
      status: 200,
      headers: {
        "content-type": "text/event-stream; charset=utf-8",
        "cache-control": "no-cache",
        "x-accel-buffering": "no",
      },
    });
  }

  const handle = async (request: Request): Promise<Response> => {
    await ready;
    const url = new URL(request.url);
    const path = url.pathname;

    if (request.method === "GET" && path === "/health") {
      return Response.json({ ok: true });
    }

    if (!authorized(request)) {
      return Response.json(
        { error: "bearer token required" },
        { status: 401, headers: { "www-authenticate": "Bearer" } },
      );
    }

    if (request.method === "GET" && path === "/models") {
      try {
        const models = await fetchModels(credentials, baseUrl);
        return Response.json({ models });
      } catch (error) {
        return Response.json(
          { error: error instanceof Error ? error.message : String(error) },
          { status: 502 },
        );
      }
    }

    const eventPath = EVENTS_PATH.exec(path);
    if (eventPath !== null && request.method === "GET") {
      const id = decodeURIComponent(eventPath[1]!);
      const entry = sessions.get(id);
      if (entry === undefined) {
        return Response.json({ error: `no session ${id}` }, { status: 404 });
      }
      return eventStream(entry, request.signal);
    }

    const runs = RUN_PATH.exec(path);
    if (runs !== null && request.method === "POST") {
      const id = decodeURIComponent(runs[1]!);
      const entry = sessions.get(id);
      if (entry === undefined) {
        return Response.json({ error: `no session ${id}` }, { status: 404 });
      }
      let body: unknown;
      try {
        body = await request.json();
      } catch {
        return Response.json(
          { error: "request body must be JSON" },
          { status: 400 },
        );
      }
      const prompt = (body as { prompt?: unknown } | null)?.prompt;
      if (typeof prompt !== "string" || prompt.trim() === "") {
        return Response.json({ error: "prompt is required" }, { status: 400 });
      }
      if (entry.runs.size > 0) {
        return Response.json(
          { error: `session ${id} already has a run in flight` },
          { status: 409 },
        );
      }
      return runStream(entry, prompt, request.signal);
    }

    const checkpoints = /^\/sessions\/([^/]+)\/checkpoints(?:\/([^/]+))?$/.exec(
      path,
    );
    if (checkpoints !== null) {
      const id = decodeURIComponent(checkpoints[1]!);
      const entry = sessions.get(id);
      if (entry === undefined) {
        return Response.json({ error: `no session ${id}` }, { status: 404 });
      }
      const checkpointId = checkpoints[2]
        ? decodeURIComponent(checkpoints[2])
        : undefined;
      if (request.method === "GET" && checkpointId === undefined) {
        return Response.json({
          checkpoints: await entry.agent.listCheckpoints(),
        });
      }
      if (request.method === "POST" && checkpointId === undefined) {
        const ref = await entry.agent.checkpoint();
        return Response.json({ checkpoint: ref }, { status: 201 });
      }
      if (request.method === "POST" && checkpointId !== undefined) {
        const ok = await entry.agent.restore(checkpointId);
        if (!ok)
          return Response.json(
            { error: `no checkpoint ${checkpointId}` },
            { status: 404 },
          );
        return Response.json({ ok: true, id, checkpointId });
      }
      if (request.method === "DELETE" && checkpointId === undefined) {
        const storePath = sessionStorePath(id);
        if (storePath === undefined) return Response.json({ pruned: 0 });
        const store = createFileSessionStore(storePath);
        const keepRaw = new URL(request.url).searchParams.get("keep");
        const keep = keepRaw === null ? 10 : Number(keepRaw);
        const pruned =
          (await store.prune?.(Number.isFinite(keep) ? keep : 10)) ?? 0;
        return Response.json({ pruned });
      }
    }

    const session = SESSION_PATH.exec(path);
    if (session !== null) {
      const id = decodeURIComponent(session[1]!);
      const entry = sessions.get(id);
      if (request.method === "DELETE") {
        const removed = sessions.get(id);
        sessions.delete(id);
        if (removed !== undefined) {
          for (const run of removed.runs) run.abort();
          for (const subscriber of removed.subscribers) subscriber.close();
        }
        return new Response(null, { status: 204 });
      }
      if (request.method === "GET") {
        if (entry === undefined) {
          return Response.json({ error: `no session ${id}` }, { status: 404 });
        }
        return sessionResponse(entry);
      }
    }

    if (request.method === "GET" && path === "/sessions") {
      return Response.json({
        sessions: [...sessions.values()].map((entry) => ({
          id: entry.id,
          cwd: entry.cwd,
          model: entry.model,
          effort: entry.effort,
        })),
      });
    }

    if (request.method === "POST" && path === "/sessions") {
      let body: { cwd?: unknown; model?: unknown; effort?: unknown } = {};
      try {
        body = (await request.json().catch(() => ({}))) as {
          cwd?: unknown;
          model?: unknown;
          effort?: unknown;
        };
      } catch {
        return Response.json(
          { error: "request body must be JSON" },
          { status: 400 },
        );
      }
      const directory = await sessionDirectory(body.cwd);
      if (!directory.ok) {
        return Response.json({ error: directory.error }, { status: 400 });
      }
      const sessionCwd = directory.path;
      const sessionModel =
        typeof body.model === "string" ? body.model : undefined;
      const sessionEffort =
        typeof body.effort === "string" && body.effort.trim() !== ""
          ? body.effort
          : undefined;
      const id = crypto.randomUUID();
      const entry: SessionEntry = {
        id,
        cwd: sessionCwd,
        model: sessionModel,
        effort: sessionEffort,
        agent: buildAgent({
          id,
          cwd: sessionCwd,
          model: sessionModel,
          effort: sessionEffort,
        }),
        runs: new Set(),
        subscribers: new Set(),
      };
      sessions.set(id, entry);
      if (sessionDir !== undefined) {
        await mkdir(sessionDir, { recursive: true });
        const store = createFileSessionStore(sessionStorePath(id)!);
        await store.save({
          version: 1,
          id: crypto.randomUUID(),
          createdAt: new Date().toISOString(),
          history: [],
          cwd: sessionCwd,
          model: sessionModel,
          effort: sessionEffort,
        });
      }
      return Response.json(
        {
          id: entry.id,
          cwd: entry.cwd,
          model: entry.model,
          effort: entry.effort,
        },
        { status: 201 },
      );
    }

    return new Response("not found", { status: 404 });
  };

  const server = Bun.serve({
    hostname: host,
    port,
    fetch: handle,
    // SSE streams go quiet between events; Bun's 10s idle timeout cuts them.
    idleTimeout: 0,
  });

  return {
    host,
    port,
    apiToken,
    tokenGenerated,
    ready,
    sessions,
    handler: handle,
    async stop(): Promise<void> {
      await ready;
      await server.stop(true);
    },
  };
}
