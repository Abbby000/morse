import {
  createKernelHost,
  type KernelHostDeps,
  type KernelSessionEndpoint,
} from "@morse/core/kernel";
import {
  isSessionEvent,
  PROTOCOL_VERSION,
  type SessionEvent,
  type SessionResponse,
} from "@morse/core/protocols";
import { authorized, parseSinceSeq } from "./http";

// Matches the event-stream version the client HTTP transport expects.
const SERVER_EVENT_VERSION = 1;

/**
 * Kernel host deps plus loopback listen address and bearer token
 * for the HTTP server. The address defaults to 127.0.0.1 on an
 * ephemeral port. When `token` is set, every route except
 * `GET /health` requires a matching bearer token.
 */
export type KernelHttpHostDeps = KernelHostDeps & {
  readonly host?: string;
  readonly port?: number;
  readonly token?: string;
};

/** The starter endpoint plus a close for its streams. */
export type KernelHttpHostEndpoint = KernelSessionEndpoint & {
  readonly sessionId: string | undefined;
  close(): void;
};

export type KernelHttpHostHandle = {
  readonly endpoint: KernelHttpHostEndpoint;
  readonly hostname: string;
  readonly baseUrl: string;
  /** The actual bound port (the ephemeral choice when 0 was requested). */
  readonly port: number;
  /**
   * Closes the starter endpoint, its streams, the HTTP server, and
   * the kernel host. Safe to call twice.
   */
  stop(): Promise<void>;
};

type SessionRecord = {
  readonly id: string;
  readonly cwd?: string;
  readonly model?: string;
  readonly effort?: string;
  lastSeq: number;
};

const sseHeaders = {
  "content-type": "text/event-stream; charset=utf-8",
  "cache-control": "no-cache",
  "x-accel-buffering": "no",
} as const;

const versionFrame = (): string =>
  `: morse-events/${SERVER_EVENT_VERSION} connected\n\n`;

const eventFrame = (event: SessionEvent): string =>
  `id: ${event.seq}\ndata: ${JSON.stringify(event)}\n\n`;

function stringField(
  value: Record<string, unknown>,
  key: string,
): string | undefined {
  const field = value[key];
  return typeof field === "string" && field !== "" ? field : undefined;
}

async function readJsonObject(
  request: Request,
): Promise<Record<string, unknown>> {
  try {
    const parsed: unknown = await request.json();
    if (
      typeof parsed === "object" &&
      parsed !== null &&
      !Array.isArray(parsed)
    ) {
      return parsed as Record<string, unknown>; // typed-ok: object, non-null, and non-array checked above
    }
  } catch {
    // An empty or invalid body reads as no fields.
  }
  return {};
}

class HttpStatusError extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = "HttpStatusError";
    this.status = status;
  }
}

/**
 * The starter's own endpoint over fetch. It speaks the same routes
 * the client HTTP transport drives, so a caller can use the kernel
 * host's `endpointFor("http-sse")` result in this process.
 */
function createStarterEndpoint(
  getBaseUrl: () => string,
  token: string | undefined,
): KernelHttpHostEndpoint {
  const subscribers = new Set<{
    onEvent: (event: SessionEvent) => void;
    lastSeq: number;
  }>();
  let sessionId: string | undefined;
  let forwardedSeq = 0;
  let lastTurnId: string | undefined;
  let streamAbort: AbortController | undefined;
  let streamRunning = false;
  let runAbort: AbortController | undefined;

  const headers = (
    extra: Record<string, string> = {},
  ): Record<string, string> => ({
    authorization: `Bearer ${token ?? ""}`,
    ...extra,
  });

  const forward = (event: SessionEvent): void => {
    if (event.seq <= forwardedSeq) return;
    forwardedSeq = event.seq;
    if (event.turnId !== undefined) lastTurnId = event.turnId;
    for (const sub of [...subscribers]) {
      if (event.seq <= sub.lastSeq) continue;
      sub.lastSeq = event.seq;
      try {
        sub.onEvent(event);
      } catch {
        // Callback errors end this subscription, not the endpoint.
        subscribers.delete(sub);
      }
    }
  };

  const parseFrame = (frame: string): SessionEvent | undefined => {
    let seq: number | undefined;
    const dataLines: string[] = [];
    for (const line of frame.split("\n")) {
      if (line.startsWith("id:")) {
        const parsed = Number(line.slice(3).trim());
        if (Number.isFinite(parsed)) seq = parsed;
      } else if (line.startsWith("data:")) {
        dataLines.push(line.slice(5).trim());
      }
    }
    if (dataLines.length === 0) return undefined;
    try {
      const parsed: unknown = JSON.parse(dataLines.join("\n"));
      if (!isSessionEvent(parsed)) return undefined;
      return seq === undefined ? parsed : { ...parsed, seq };
    } catch {
      return undefined;
    }
  };

  const consumeSse = async (
    response: Response,
    signal?: AbortSignal,
  ): Promise<void> => {
    const body = response.body;
    if (body === null) return;
    const reader = body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    const drain = (flush: boolean): void => {
      const frames = buffer.split("\n\n");
      buffer = flush ? "" : (frames.pop() ?? "");
      for (const frame of frames) {
        const event = parseFrame(frame);
        if (event !== undefined) forward(event);
      }
    };
    const onAbort = (): void => {
      void reader.cancel().catch(() => undefined);
    };
    signal?.addEventListener("abort", onAbort, { once: true });
    const pump = async (): Promise<void> => {
      const { done, value } = await reader.read();
      if (done) {
        drain(true);
        return;
      }
      buffer += decoder.decode(value, { stream: true });
      drain(false);
      return pump();
    };
    try {
      await pump();
    } catch (error) {
      if (signal?.aborted !== true) throw error;
    } finally {
      signal?.removeEventListener("abort", onAbort);
      reader.releaseLock();
    }
  };

  const resetStreams = (): void => {
    runAbort?.abort();
    streamAbort?.abort();
    streamAbort = undefined;
    streamRunning = false;
    forwardedSeq = 0;
    lastTurnId = undefined;
    for (const sub of subscribers) sub.lastSeq = 0;
  };

  const startEventStream = (fromSeq: number): void => {
    if (streamRunning || sessionId === undefined) return;
    streamRunning = true;
    streamAbort = new AbortController();
    const signal = streamAbort.signal;
    const sid = sessionId;
    const connect = async (since: number): Promise<void> => {
      if (signal.aborted) return;
      try {
        const response = await fetch(
          `${getBaseUrl()}/sessions/${encodeURIComponent(sid)}/events?since=${since}`,
          { headers: headers({ accept: "text/event-stream" }), signal },
        );
        if (!response.ok) {
          throw new HttpStatusError(response.status, "events");
        }
        await consumeSse(response, signal);
      } catch {
        if (signal.aborted) return;
      }
      if (signal.aborted) return;
      await new Promise((resolve) => setTimeout(resolve, 100));
      return connect(forwardedSeq);
    };
    void connect(Math.max(fromSeq, forwardedSeq)).finally(() => {
      streamRunning = false;
    });
  };

  const jsonRequest = async (
    path: string,
    init: { method?: string; body?: Record<string, unknown> } = {},
  ): Promise<Record<string, unknown>> => {
    const response = await fetch(`${getBaseUrl()}${path}`, {
      method: init.method ?? "GET",
      headers: headers(
        init.body === undefined ? {} : { "content-type": "application/json" },
      ),
      ...(init.body === undefined ? {} : { body: JSON.stringify(init.body) }),
    });
    if (!response.ok) {
      throw new HttpStatusError(
        response.status,
        `server responded ${response.status}`,
      );
    }
    const parsed: unknown = await response.json();
    if (
      typeof parsed !== "object" ||
      parsed === null ||
      Array.isArray(parsed)
    ) {
      throw new HttpStatusError(502, "server returned a non-object body");
    }
    return parsed as Record<string, unknown>; // typed-ok: object, non-null, and non-array checked above
  };

  const ok = (
    id: string | number | null,
    result: unknown,
  ): SessionResponse => ({
    jsonrpc: "2.0",
    id,
    result,
  });
  const fail = (
    id: string | number | null,
    code: number,
    message: string,
    data?: unknown,
  ): SessionResponse => ({
    jsonrpc: "2.0",
    id,
    error: { code, message, ...(data === undefined ? {} : { data }) },
  });

  const endpoint: KernelHttpHostEndpoint = {
    info: { transport: "http-sse", protocolVersion: PROTOCOL_VERSION },
    get sessionId() {
      return sessionId;
    },
    subscribe(fromSeq, onEvent) {
      const sub = { onEvent, lastSeq: fromSeq };
      subscribers.add(sub);
      startEventStream(fromSeq);
      return () => {
        subscribers.delete(sub);
        if (subscribers.size === 0) {
          streamAbort?.abort();
          streamAbort = undefined;
          streamRunning = false;
        }
      };
    },
    async request(request) {
      const id = request.id ?? null;
      const params = request.params ?? {};
      const sid = stringField(params, "sessionId") ?? sessionId;
      try {
        switch (request.method) {
          case "session.create": {
            const body: Record<string, unknown> = {};
            for (const key of [
              "sessionId",
              "cwd",
              "model",
              "effort",
            ] as const) {
              const value = stringField(params, key);
              if (value !== undefined) body[key] = value;
            }
            const created = await jsonRequest("/sessions", {
              method: "POST",
              body,
            });
            const newId = stringField(created, "id");
            if (newId === undefined) {
              return fail(id, -32603, "server did not return a session id");
            }
            sessionId = newId;
            resetStreams();
            return ok(id, { sessionId: newId, lastSeq: 0 });
          }
          case "session.list": {
            const body = await jsonRequest("/sessions");
            const sessions = body["sessions"];
            return ok(id, {
              sessions: Array.isArray(sessions)
                ? sessions.map((entry) => ({
                    sessionId:
                      typeof entry === "object" && entry !== null
                        ? (stringField(
                            entry as Record<string, unknown>,
                            "id",
                          ) ?? "")
                        : "",
                    lastSeq: 0,
                  }))
                : [],
            });
          }
          case "session.resume": {
            if (sid === undefined) {
              return fail(id, -32602, "Invalid params: sessionId is required");
            }
            await jsonRequest(`/sessions/${encodeURIComponent(sid)}`);
            sessionId = sid;
            resetStreams();
            const lastSeq = params["lastSeq"];
            return ok(id, {
              sessionId: sid,
              lastSeq: typeof lastSeq === "number" ? lastSeq : 0,
            });
          }
          case "turn.submit": {
            const text = stringField(params, "text");
            if (sid === undefined) {
              return fail(id, -32602, "Invalid params: sessionId is required");
            }
            if (text === undefined) {
              return fail(id, -32602, "Invalid params: text is required");
            }
            runAbort = new AbortController();
            const response = await fetch(
              `${getBaseUrl()}/sessions/${encodeURIComponent(sid)}/runs`,
              {
                method: "POST",
                headers: headers({
                  accept: "text/event-stream",
                  "content-type": "application/json",
                }),
                body: JSON.stringify({ prompt: text }),
                signal: runAbort.signal,
              },
            );
            if (!response.ok) {
              throw new HttpStatusError(response.status, "run rejected");
            }
            await consumeSse(response, runAbort.signal);
            return ok(id, {
              sessionId: sid,
              turnId: lastTurnId ?? "turn-1",
            });
          }
          case "turn.interrupt": {
            runAbort?.abort();
            return ok(id, { sessionId: sid ?? "", interrupted: true });
          }
          case "session.close": {
            if (sid === undefined) {
              return fail(id, -32602, "Invalid params: sessionId is required");
            }
            const response = await fetch(
              `${getBaseUrl()}/sessions/${encodeURIComponent(sid)}`,
              { method: "DELETE", headers: headers() },
            );
            if (!response.ok && response.status !== 404) {
              throw new HttpStatusError(response.status, "close rejected");
            }
            if (sid === sessionId) sessionId = undefined;
            return ok(id, { sessionId: sid, lastSeq: 0 });
          }
          default:
            return fail(
              id,
              -32000,
              `method not implemented by the server host: ${request.method}`,
              { kind: "not_implemented", method: request.method },
            );
        }
      } catch (error) {
        if (error instanceof HttpStatusError) {
          return fail(
            id,
            error.status === 401 ? -32001 : -32603,
            error.message,
            {
              kind: "http_error",
              status: error.status,
            },
          );
        }
        return fail(
          id,
          -32603,
          error instanceof Error ? error.message : String(error),
          { kind: "internal_error" },
        );
      }
    },
    close() {
      runAbort?.abort();
      streamAbort?.abort();
      streamRunning = false;
      subscribers.clear();
    },
  };
  return endpoint;
}

export async function startKernelHttpHost(
  deps: KernelHttpHostDeps,
): Promise<KernelHttpHostHandle> {
  const {
    host: listenHost = "127.0.0.1",
    port: listenPort = 0,
    token,
    ...kernelDeps
  } = deps;

  const sessions = new Map<string, SessionRecord>();
  const runningSessions = new Set<string>();
  const streamAborts = new Set<AbortController>();
  let boundHostname = listenHost;
  let boundPort = listenPort;
  let starterEndpoint: KernelHttpHostEndpoint | undefined;
  let server: ReturnType<typeof Bun.serve> | undefined;

  const host = createKernelHost({
    ...kernelDeps,
    createHttpSseEndpoint: () => {
      if (starterEndpoint !== undefined) return starterEndpoint;
      starterEndpoint = createStarterEndpoint(
        () => `http://${boundHostname}:${boundPort}`,
        token,
      );
      return starterEndpoint;
    },
  });

  const unauthorized = (): Response =>
    Response.json(
      { error: "bearer token required" },
      { status: 401, headers: { "www-authenticate": "Bearer" } },
    );

  const handler = host.sessionProtocol.bind(host);

  const streamResponse = (input: {
    sessionId: string;
    since: number;
    requestSignal: AbortSignal;
    stopOnTerminal: boolean;
  }): Response => {
    const encoder = new TextEncoder();
    const abort = new AbortController();
    streamAborts.add(abort);
    const onRequestAbort = (): void => abort.abort();
    if (input.requestSignal.aborted) abort.abort();
    else {
      input.requestSignal.addEventListener("abort", onRequestAbort, {
        once: true,
      });
    }
    const record = sessions.get(input.sessionId);
    const stream = new ReadableStream<Uint8Array>({
      type: "bytes",
      start(controller) {
        let closed = false;
        let iterator: AsyncIterator<SessionEvent> | undefined;
        const finish = (error?: unknown): void => {
          if (closed) return;
          closed = true;
          streamAborts.delete(abort);
          abort.signal.removeEventListener("abort", finishAbort);
          input.requestSignal.removeEventListener("abort", onRequestAbort);
          void iterator?.return?.().catch(() => undefined);
          try {
            if (error === undefined) controller.close();
            else controller.error(error);
          } catch {
            // Already closed by the peer.
          }
        };
        const finishAbort = (): void => finish();
        abort.signal.addEventListener("abort", finishAbort, { once: true });
        if (abort.signal.aborted) {
          finish();
          return;
        }
        controller.enqueue(encoder.encode(versionFrame()));
        const pump = async (): Promise<void> => {
          iterator = handler().eventsFrom(input.since)[Symbol.asyncIterator]();
          try {
            for (;;) {
              if (closed || abort.signal.aborted) break;
              // eslint-disable-next-line no-await-in-loop -- the pump must wait for the next event before it can forward it
              const next = await iterator.next();
              if (next.done || closed || abort.signal.aborted) break;
              const event = next.value;
              if (event.sessionId !== input.sessionId) continue;
              if (record !== undefined && event.seq > record.lastSeq) {
                record.lastSeq = event.seq;
              }
              try {
                controller.enqueue(encoder.encode(eventFrame(event)));
              } catch {
                break;
              }
              if (
                input.stopOnTerminal &&
                (event.type === "turn.completed" ||
                  event.type === "turn.failed")
              ) {
                break;
              }
            }
          } catch (error) {
            finish(error);
            return;
          }
          finish();
        };
        void pump();
      },
    });
    return new Response(stream, { status: 200, headers: sseHeaders });
  };

  const fetchHandler = async (request: Request): Promise<Response> => {
    const url = new URL(request.url);
    const path = url.pathname;

    if (request.method === "GET" && path === "/health") {
      return Response.json({ ok: true });
    }
    if (token !== undefined && token !== "" && !authorized(request, token)) {
      return unauthorized();
    }

    if (request.method === "POST" && path === "/sessions") {
      const body = await readJsonObject(request);
      const params: Record<string, unknown> = {};
      const requestedId = stringField(body, "sessionId");
      if (requestedId !== undefined) params["sessionId"] = requestedId;
      const cwd = stringField(body, "cwd");
      if (cwd !== undefined) params["cwd"] = cwd;
      const response = await handler().dispatch({
        jsonrpc: "2.0",
        method: "session.create",
        params,
        id: 1,
      });
      if (response.error !== undefined) {
        return Response.json(
          { error: response.error.message },
          { status: 500 },
        );
      }
      const result = response.result as {
        sessionId?: unknown;
        lastSeq?: unknown;
      };
      const id = typeof result.sessionId === "string" ? result.sessionId : "";
      if (id === "") {
        return Response.json(
          { error: "server did not return a session id" },
          { status: 500 },
        );
      }
      const record: SessionRecord = {
        id,
        ...(cwd === undefined ? {} : { cwd }),
        ...(stringField(body, "model") === undefined
          ? {}
          : { model: stringField(body, "model") }),
        ...(stringField(body, "effort") === undefined
          ? {}
          : { effort: stringField(body, "effort") }),
        lastSeq: typeof result.lastSeq === "number" ? result.lastSeq : 0,
      };
      sessions.set(id, record);
      return Response.json(
        {
          id: record.id,
          cwd: record.cwd,
          model: record.model,
          effort: record.effort,
        },
        { status: 201 },
      );
    }

    if (request.method === "GET" && path === "/sessions") {
      const response = await handler().dispatch({
        jsonrpc: "2.0",
        method: "session.list",
        id: 1,
      });
      const result = response.result as
        { sessions?: readonly { sessionId: string }[] } | undefined;
      const listed = result?.sessions ?? [];
      return Response.json({
        sessions: listed.map((entry) => {
          const record = sessions.get(entry.sessionId);
          return {
            id: entry.sessionId,
            cwd: record?.cwd,
            model: record?.model,
            effort: record?.effort,
          };
        }),
      });
    }

    if (request.method === "GET" && path === "/models") {
      const response = await handler().dispatch({
        jsonrpc: "2.0",
        method: "capabilities.list",
        params: {},
        id: 1,
      });
      const result = response.result as
        { capabilities?: unknown; models?: unknown } | undefined;
      const models = result?.capabilities ?? result?.models ?? [];
      return Response.json({ models: Array.isArray(models) ? models : [] });
    }

    const sessionMatch = /^\/sessions\/([^/]+)(\/(events|runs))?$/.exec(path);
    if (sessionMatch !== null) {
      const id = decodeURIComponent(sessionMatch[1]!);
      const record = sessions.get(id);
      const tail = sessionMatch[3];

      if (tail === undefined && request.method === "GET") {
        if (record === undefined) {
          return Response.json({ error: `no session ${id}` }, { status: 404 });
        }
        return Response.json({
          id: record.id,
          cwd: record.cwd,
          model: record.model,
          effort: record.effort,
        });
      }

      if (tail === undefined && request.method === "DELETE") {
        if (record !== undefined) {
          await handler().dispatch({
            jsonrpc: "2.0",
            method: "session.close",
            params: { sessionId: id },
            id: 1,
          });
          sessions.delete(id);
        }
        return new Response(null, { status: 204 });
      }

      if (tail === "events" && request.method === "GET") {
        if (record === undefined) {
          return Response.json({ error: `no session ${id}` }, { status: 404 });
        }
        return streamResponse({
          sessionId: id,
          since: parseSinceSeq(request),
          requestSignal: request.signal,
          stopOnTerminal: false,
        });
      }

      if (tail === "runs" && request.method === "POST") {
        if (record === undefined) {
          return Response.json({ error: `no session ${id}` }, { status: 404 });
        }
        const body = await readJsonObject(request);
        const prompt = stringField(body, "prompt");
        if (prompt === undefined) {
          return Response.json(
            { error: "prompt is required" },
            { status: 400 },
          );
        }
        if (runningSessions.has(id)) {
          return Response.json(
            { error: `session ${id} already has a run in flight` },
            { status: 409 },
          );
        }
        runningSessions.add(id);
        const dispatchPromise = handler().dispatch({
          jsonrpc: "2.0",
          method: "turn.submit",
          params: { sessionId: id, text: prompt },
          id: 1,
        });
        void dispatchPromise
          .catch(() => undefined)
          .finally(() => {
            runningSessions.delete(id);
          });
        return streamResponse({
          sessionId: id,
          since: record.lastSeq,
          requestSignal: request.signal,
          stopOnTerminal: true,
        });
      }
    }

    return new Response("not found", { status: 404 });
  };

  try {
    await host.start();
    server = Bun.serve({
      hostname: listenHost,
      port: listenPort,
      fetch: fetchHandler,
      // SSE streams go quiet between events; Bun's 10s idle timeout cuts them.
      idleTimeout: 0,
    });
  } catch (error) {
    server?.stop(true);
    await host.stop().catch(() => undefined);
    throw error;
  }

  boundHostname = server.hostname ?? listenHost;
  boundPort = server.port ?? listenPort;
  host.endpointFor("http-sse");
  if (starterEndpoint === undefined) {
    server.stop(true);
    await host.stop();
    throw new Error("kernel http host endpoint was not created");
  }
  const endpoint = starterEndpoint;
  const baseUrl = `http://${boundHostname}:${boundPort}`;
  let stopPromise: Promise<void> | undefined;

  return {
    endpoint,
    hostname: boundHostname,
    baseUrl,
    port: boundPort,
    stop() {
      stopPromise ??= (async (): Promise<void> => {
        endpoint.close();
        for (const abort of [...streamAborts]) abort.abort();
        await server?.stop(true);
        await host.stop();
      })();
      return stopPromise;
    },
  };
}
