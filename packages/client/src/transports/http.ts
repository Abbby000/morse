/**
 * HTTP plus SSE transport for browser surfaces.
 *
 * The server host streams raw agent events with sequence numbers in
 * SSE id fields. The client reducer folds session events. This
 * transport owns the translation between those two dialects. The
 * socket transport needs no translation because the protocol handler
 * already emits session events.
 */
import type {
  SessionMethod,
  SessionRequest,
  SessionResponse,
} from "@morse/protocol";
import type { SessionEvent, SessionEndpoint } from "../contract";

type ServerEvent = Readonly<Record<string, unknown>> & {
  readonly type: string;
};

/** Highest server event wire version this transport can fold. */
export const SERVER_EVENT_VERSION = 1;

class VersionError extends Error {
  readonly version: number;
  constructor(version: number) {
    super(
      `server event version ${version} is newer than supported ${SERVER_EVENT_VERSION}`,
    );
    this.name = "VersionError";
    this.version = version;
  }
}

function fieldOf(value: unknown, key: string): unknown {
  if (typeof value !== "object" || value === null) return undefined;
  for (const [entryKey, entryValue] of Object.entries(value)) {
    if (entryKey === key) return entryValue;
  }
  return undefined;
}

function stringField(value: unknown, key: string): string | undefined {
  const field = fieldOf(value, key);
  return typeof field === "string" && field !== "" ? field : undefined;
}

function numberField(value: unknown, key: string): number | undefined {
  const field = fieldOf(value, key);
  return typeof field === "number" && Number.isFinite(field)
    ? field
    : undefined;
}

export type ServerEventTranslator = {
  translate(
    sessionId: string,
    seq: number,
    raw: ServerEvent,
  ): SessionEvent | undefined;
  readonly highWaterSeq: number;
  readonly turn: number;
};

type BuilderResult = {
  readonly type: string;
  readonly itemId: string;
  readonly data: Readonly<Record<string, unknown>>;
};

/**
 * Stateful translator from server agent events to the client session
 * events the shared reducer folds. Owns turn numbering and the
 * duplicate high-water mark. Returns undefined for duplicates.
 */
export function createTranslator(): ServerEventTranslator {
  let turn = 0;
  let toolCount = 0;
  let highWaterSeq = 0;

  const builders: Partial<
    Record<
      string,
      (raw: ServerEvent, turnId: string, seq: number) => BuilderResult
    >
  > = {
    user_message: (raw, turnId) => ({
      type: "message.user",
      itemId: `${turnId}-user`,
      data: { text: stringField(raw, "text") ?? "" },
    }),
    run_start: (_raw, turnId) => ({
      type: "turn.started",
      itemId: turnId,
      data: {},
    }),
    reasoning_delta: (raw, turnId) => ({
      type: "message.delta",
      itemId: `${turnId}-reasoning`,
      data: { text: stringField(raw, "text") ?? "", reasoning: true },
    }),
    assistant_text_delta: (raw, turnId) => ({
      type: "message.delta",
      itemId: `${turnId}-assistant`,
      data: { text: stringField(raw, "text") ?? "" },
    }),
    assistant_reset: (_raw, turnId) => ({
      type: "message.reset",
      itemId: `${turnId}-assistant`,
      data: {},
    }),
    tool_call: (raw, turnId) => {
      toolCount += 1;
      return {
        type: "tool.call",
        itemId: `${turnId}-tool-${toolCount}`,
        data: { call: raw["call"] ?? {} },
      };
    },
    tool_result: (raw, turnId, seq) => ({
      type: "tool.result",
      itemId: `${turnId}-tool-${seq}`,
      data: { call: raw["call"] ?? {}, result: raw["result"] ?? {} },
    }),
    usage: (raw, turnId, seq) => ({
      type: "usage.recorded",
      itemId: `${turnId}-usage-${seq}`,
      data: { usage: raw["usage"] ?? {}, purpose: raw["purpose"] ?? "turn" },
    }),
    compaction: (raw, turnId, seq) => ({
      type: "compaction.applied",
      itemId: `${turnId}-compaction-${seq}`,
      data: { removed: numberField(raw, "removed") ?? 0 },
    }),
    run_complete: (raw, turnId) => ({
      type: "turn.finished",
      itemId: turnId,
      data: {
        stopReason: stringField(raw, "stopReason") ?? "end_turn",
        usage: raw["usage"] ?? {},
        model: stringField(raw, "model") ?? "",
        contextPercent: numberField(raw, "contextPercent") ?? 0,
      },
    }),
  };

  return {
    get highWaterSeq() {
      return highWaterSeq;
    },
    get turn() {
      return turn;
    },
    translate(sessionId, seq, raw) {
      if (seq <= highWaterSeq) return undefined;
      highWaterSeq = seq;
      if (raw["type"] === "run_start") {
        turn += 1;
        toolCount = 0;
      }
      const turnId = `turn-${turn}`;
      const build =
        builders[raw["type"]] ??
        ((thing: ServerEvent, id: string, at: number): BuilderResult => ({
          type: thing["type"],
          itemId: `${id}-${at}`,
          data: { ...thing },
        }));
      const built = build(raw, turnId, seq);
      return {
        seq,
        sessionId,
        turnId,
        ts: new Date().toISOString(),
        type: built.type,
        itemId: built.itemId,
        data: built.data,
      };
    },
  };
}

export type HttpEndpointOptions = {
  readonly baseUrl: string;
  readonly getToken: () => string;
  readonly fetchFn?: typeof fetch;
};

export type HttpSessionEndpoint = SessionEndpoint & {
  readonly sessionId: string | undefined;
  close(): void;
};

class HttpError extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = "HttpError";
    this.status = status;
  }
}

const ok = (id: SessionRequest["id"], result: unknown): SessionResponse => ({
  jsonrpc: "2.0",
  id: id ?? null,
  result,
});

const fail = (
  id: SessionRequest["id"],
  code: number,
  message: string,
  data?: unknown,
): SessionResponse => ({
  jsonrpc: "2.0",
  id: id ?? null,
  error: { code, message, ...(data === undefined ? {} : { data }) },
});

const notImplemented = (
  id: SessionRequest["id"],
  method: string,
): SessionResponse =>
  fail(id, -32000, `method not implemented by the server host: ${method}`, {
    kind: "not_implemented",
    method,
  });

type ParsedFrame = {
  readonly seq: number | undefined;
  readonly version: number | undefined;
  readonly dataLines: readonly string[];
};

function parseFrame(frame: string): ParsedFrame {
  let seq: number | undefined;
  let version: number | undefined;
  const dataLines: string[] = [];
  for (const line of frame.split("\n")) {
    if (line.startsWith(":")) {
      const comment = line.slice(1).trim();
      if (comment.startsWith("morse-events/")) {
        const parsed = Number.parseInt(
          comment.slice("morse-events/".length).split(" ")[0] ?? "",
          10,
        );
        if (Number.isFinite(parsed)) version = parsed;
      }
    } else if (line.startsWith("id:")) {
      const parsed = Number(line.slice(3).trim());
      if (Number.isFinite(parsed)) seq = parsed;
    } else if (line.startsWith("data:")) {
      dataLines.push(line.slice(5).trim());
    }
  }
  return { seq, version, dataLines };
}

/**
 * Browser endpoint over the headless server HTTP and SSE routes.
 * Requests map to server routes. Event streams are consumed with
 * fetch so the bearer token can ride in a header. Duplicate frames
 * from the run stream and the events stream fold once by sequence.
 */
export function createHttpEndpoint(
  options: HttpEndpointOptions,
): HttpSessionEndpoint {
  const fetchFn = options.fetchFn ?? fetch;
  const base = options.baseUrl.replace(/\/$/, "");
  let translator = createTranslator();
  const subscribers = new Set<(event: SessionEvent) => void>();
  let sessionId: string | undefined;
  let runAbort: AbortController | undefined;
  let streamAbort: AbortController | undefined;
  let streamRunning = false;

  // Switching sessions restarts sequence space. Fresh translator
  // state keeps the new session seqs from reading as duplicates.
  const resetForSession = (): void => {
    translator = createTranslator();
    runAbort?.abort();
    streamAbort?.abort();
    streamAbort = undefined;
    streamRunning = false;
  };

  const headers = (
    extra: Record<string, string> = {},
  ): Record<string, string> => ({
    authorization: `Bearer ${options.getToken()}`,
    ...extra,
  });

  const emit = (event: SessionEvent): void => {
    for (const listener of [...subscribers]) listener(event);
  };

  const forward = (seq: number, raw: ServerEvent): void => {
    if (sessionId === undefined) return;
    const translated = translator.translate(sessionId, seq, raw);
    if (translated !== undefined) emit(translated);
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
        const { seq, version, dataLines } = parseFrame(frame);
        if (version !== undefined && version > SERVER_EVENT_VERSION) {
          throw new VersionError(version);
        }
        if (seq === undefined || dataLines.length === 0) continue;
        try {
          const parsed: unknown = JSON.parse(dataLines.join("\n"));
          if (
            typeof parsed === "object" &&
            parsed !== null &&
            "type" in parsed
          ) {
            const typeValue: unknown = parsed.type;
            if (typeof typeValue === "string") {
              forward(seq, { ...parsed, type: typeValue });
            }
          }
        } catch {
          // A malformed frame is dropped. The next sequence still folds.
        }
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

  const jsonRequest = async (
    path: string,
    init: { method?: string; body?: unknown } = {},
  ): Promise<unknown> => {
    const response = await fetchFn(`${base}${path}`, {
      method: init.method ?? "GET",
      headers: headers(
        init.body === undefined ? {} : { "content-type": "application/json" },
      ),
      ...(init.body === undefined ? {} : { body: JSON.stringify(init.body) }),
    });
    if (!response.ok) {
      throw new HttpError(
        response.status,
        `server responded ${response.status}`,
      );
    }
    return response.json();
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
        const response = await fetchFn(
          `${base}/sessions/${encodeURIComponent(sid)}/events?since=${since}`,
          {
            headers: headers({ accept: "text/event-stream" }),
            signal,
          },
        );
        if (!response.ok) throw new HttpError(response.status, "events");
        await consumeSse(response, signal);
      } catch (error) {
        // A newer wire version never retries into a reconnect loop.
        if (signal.aborted || error instanceof VersionError) return;
      }
      if (signal.aborted) return;
      await new Promise((resolve) => setTimeout(resolve, 500));
      return connect(translator.highWaterSeq);
    };
    void connect(Math.max(fromSeq, translator.highWaterSeq)).finally(() => {
      streamRunning = false;
    });
  };

  type HandlerInput = {
    readonly id: SessionRequest["id"];
    readonly params: Readonly<Record<string, unknown>>;
    readonly sid: string | undefined;
  };
  type Handler = (input: HandlerInput) => Promise<SessionResponse>;

  const handlers: Partial<Record<SessionMethod, Handler>> = {
    "session.create": async ({ id, params }) => {
      const body: Record<string, unknown> = {};
      const cwd = stringField(params, "cwd");
      const model = stringField(params, "model");
      const effort = stringField(params, "effort");
      if (cwd !== undefined) body["cwd"] = cwd;
      if (model !== undefined) body["model"] = model;
      if (effort !== undefined) body["effort"] = effort;
      const created = await jsonRequest("/sessions", {
        method: "POST",
        body,
      });
      const newId = stringField(created, "id");
      if (newId === undefined) {
        return fail(id, -32603, "server did not return a session id");
      }
      sessionId = newId;
      resetForSession();
      (endpoint.info as { sessionId?: string }).sessionId = newId; // typed-ok: info is this endpoint's own mutable record
      return ok(id, { sessionId: newId, lastSeq: 0 });
    },
    "session.list": async ({ id }) => {
      const body = await jsonRequest("/sessions");
      const sessions = fieldOf(body, "sessions");
      return ok(id, {
        sessions: Array.isArray(sessions)
          ? sessions.map((entry) => ({
              sessionId: stringField(entry, "id") ?? "",
              lastSeq: 0,
            }))
          : [],
      });
    },
    "session.resume": async ({ id, params, sid }) => {
      if (params["items"] !== undefined) {
        return notImplemented(id, "session.resume");
      }
      if (sid === undefined) {
        return fail(id, -32602, "Invalid params: sessionId is required");
      }
      await jsonRequest(`/sessions/${encodeURIComponent(sid)}`);
      sessionId = sid;
      resetForSession();
      (endpoint.info as { sessionId?: string }).sessionId = sid; // typed-ok: info is this endpoint's own mutable record
      return ok(id, {
        sessionId: sid,
        lastSeq: numberField(params, "lastSeq") ?? 0,
      });
    },
    "turn.submit": async ({ id, params, sid }) => {
      const text = stringField(params, "text");
      if (sid === undefined) {
        return fail(id, -32602, "Invalid params: sessionId is required");
      }
      if (text === undefined) {
        return fail(id, -32602, "Invalid params: text is required");
      }
      runAbort = new AbortController();
      const response = await fetchFn(
        `${base}/sessions/${encodeURIComponent(sid)}/runs`,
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
        throw new HttpError(response.status, "run rejected");
      }
      await consumeSse(response, runAbort.signal);
      return ok(id, {
        sessionId: sid,
        turnId: `turn-${translator.turn}`,
      });
    },
    "turn.interrupt": async ({ id, sid }) => {
      runAbort?.abort();
      return ok(id, {
        sessionId: sid ?? "",
        interrupted: true,
      });
    },
    "checkpoint.restore": async ({ id, params, sid }) => {
      const checkpointId = stringField(params, "checkpointId");
      if (sid === undefined || checkpointId === undefined) {
        return fail(
          id,
          -32602,
          "Invalid params: sessionId and checkpointId are required",
        );
      }
      const result = await jsonRequest(
        `/sessions/${encodeURIComponent(sid)}/checkpoints/${encodeURIComponent(checkpointId)}`,
        { method: "POST" },
      );
      return ok(id, result);
    },
    "capabilities.list": async ({ id }) => {
      const body = await jsonRequest("/models");
      return ok(id, { models: fieldOf(body, "models") ?? [] });
    },
  };

  const endpoint: HttpSessionEndpoint = {
    info: {
      transport: "http-sse",
      protocolVersion: "1.0.0",
    },
    get sessionId() {
      return sessionId;
    },
    subscribe(fromSeq, onEvent) {
      subscribers.add(onEvent);
      startEventStream(fromSeq);
      return () => {
        subscribers.delete(onEvent);
        if (subscribers.size === 0) {
          streamAbort?.abort();
          streamAbort = undefined;
          streamRunning = false;
        }
      };
    },
    async request(request: SessionRequest): Promise<SessionResponse> {
      const id = request.id ?? null;
      const params = request.params ?? {};
      const sid = stringField(params, "sessionId") ?? sessionId;
      try {
        const handler = handlers[request.method];
        if (handler === undefined) {
          return notImplemented(id, request.method);
        }
        return await handler({ id, params, sid });
      } catch (error) {
        if (error instanceof VersionError) {
          return fail(id, -32001, error.message, {
            kind: "version_rejected",
            version: error.version,
          });
        }
        if (error instanceof HttpError) {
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
