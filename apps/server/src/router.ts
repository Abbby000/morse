import { authorized, eventStream, runStream, sessionResponse } from "./http";
import type { HandlerEnvironment } from "./types";

const RUN_PATH = /^\/sessions\/([^/]+)\/runs$/;
const EVENTS_PATH = /^\/sessions\/([^/]+)\/events$/;
const SESSION_PATH = /^\/sessions\/([^/]+)$/;
const CHECKPOINTS_PATH = /^\/sessions\/([^/]+)\/checkpoints(?:\/([^/]+))?$/;

export function createRequestHandler(
  environment: HandlerEnvironment,
): (request: Request) => Promise<Response> {
  const { apiToken, remote, ready, sessions } = environment;

  return async (request: Request): Promise<Response> => {
    await ready;
    const url = new URL(request.url);
    const path = url.pathname;

    if (request.method === "GET" && path === "/health") {
      return Response.json({ ok: true });
    }

    if (!authorized(request, apiToken)) {
      return Response.json(
        { error: "bearer token required" },
        { status: 401, headers: { "www-authenticate": "Bearer" } },
      );
    }

    if (request.method === "GET" && path === "/models") {
      try {
        const models = await remote.models.list();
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
      const entry = sessions.sessions.get(id);
      if (entry === undefined) {
        return Response.json({ error: `no session ${id}` }, { status: 404 });
      }
      const sinceRaw =
        request.headers.get("last-event-id") ?? url.searchParams.get("since");
      const since =
        sinceRaw !== null && /^\d+$/.test(sinceRaw) ? Number(sinceRaw) : 0;
      return eventStream(entry, request.signal, since);
    }

    const runs = RUN_PATH.exec(path);
    if (runs !== null && request.method === "POST") {
      const id = decodeURIComponent(runs[1]!);
      const entry = sessions.sessions.get(id);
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

    const checkpoints = CHECKPOINTS_PATH.exec(path);
    if (checkpoints !== null) {
      const id = decodeURIComponent(checkpoints[1]!);
      const entry = sessions.sessions.get(id);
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
        const keepRaw = new URL(request.url).searchParams.get("keep");
        const keep = keepRaw === null ? 10 : Number(keepRaw);
        const pruned = await sessions.prune(
          id,
          Number.isFinite(keep) ? keep : 10,
        );
        return Response.json({ pruned });
      }
    }

    const session = SESSION_PATH.exec(path);
    if (session !== null) {
      const id = decodeURIComponent(session[1]!);
      const entry = sessions.sessions.get(id);
      if (request.method === "DELETE") {
        await sessions.remove(id);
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
        sessions: [...sessions.sessions.values()].map((entry) => ({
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
      const directory = await sessions.directory(body.cwd);
      if (!directory.ok) {
        return Response.json({ error: directory.error }, { status: 400 });
      }
      const sessionModel =
        typeof body.model === "string" ? body.model : undefined;
      const sessionEffort =
        typeof body.effort === "string" && body.effort.trim() !== ""
          ? body.effort
          : undefined;
      const entry = await sessions.create({
        cwd: directory.path,
        model: sessionModel,
        effort: sessionEffort,
      });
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
}
