import { createCoreRuntime } from "@morse/core";
import { resolveServerConfig } from "./config";
import { authorized, parseSinceSeq } from "./http";
import { createRequestHandler } from "./router";
import { createServerSessions } from "./sessions";
import type {
  EventSubscriber,
  MorseServerHandle,
  ServerOptions,
} from "./types";

export type {
  EventSubscriber,
  MorseServerHandle,
  ServerOptions,
  SessionEntry,
} from "./types";
export { startKernelHttpHost } from "./kernel-http-host";
export type {
  KernelHttpHostDeps,
  KernelHttpHostEndpoint,
  KernelHttpHostHandle,
} from "./kernel-http-host";

export function createMorseServer(
  options: ServerOptions = {},
): MorseServerHandle {
  const config = resolveServerConfig(options);
  const runtime = createCoreRuntime();
  const sessions = createServerSessions(config, runtime);
  const handler = createRequestHandler({
    apiToken: config.apiToken,
    remote: config.remote,
    ready: sessions.ready,
    sessions,
  });

  const subscribersBySocket = new WeakMap<object, EventSubscriber>();

  const server = Bun.serve<{ sessionId: string; since: number }>({
    hostname: config.host,
    port: config.port,
    fetch(request, srv) {
      const url = new URL(request.url);
      const wsMatch = /^\/sessions\/([^/]+)\/ws$/.exec(url.pathname);
      if (wsMatch !== null && request.method === "GET") {
        if (!authorized(request, config.apiToken)) {
          return Response.json(
            { error: "bearer token required" },
            { status: 401, headers: { "www-authenticate": "Bearer" } },
          );
        }
        const id = decodeURIComponent(wsMatch[1]!);
        if (!sessions.sessions.has(id)) {
          return Response.json(
            { error: `no session ${id}` },
            { status: 404 },
          );
        }
        if (srv.upgrade(request, { data: { sessionId: id, since: parseSinceSeq(request) } })) {
          return undefined;
        }
        return new Response("websocket upgrade failed", { status: 400 });
      }
      return handler(request);
    },
    websocket: {
      open(ws) {
        const entry = sessions.sessions.get(ws.data.sessionId);
        if (entry === undefined) {
          ws.close(4404, "no session");
          return;
        }
        for (const buffered of entry.bufferedEvents) {
          if (buffered.seq <= ws.data.since) continue;
          ws.send(JSON.stringify({ seq: buffered.seq, event: buffered.event }));
        }
        const subscriber: EventSubscriber = {
          send: (event, seq) => {
            ws.send(JSON.stringify({ seq, event }));
          },
          close: () => {
            try {
              ws.close();
            } catch {
              // Already closed by the peer; nothing to clean up server-side.
            }
          },
        };
        subscribersBySocket.set(ws, subscriber);
        entry.subscribers.add(subscriber);
      },
      close(ws) {
        const subscriber = subscribersBySocket.get(ws);
        if (subscriber !== undefined) {
          sessions.sessions.get(ws.data.sessionId)?.subscribers.delete(subscriber);
          subscribersBySocket.delete(ws);
        }
      },
    },
    // SSE and WS streams go quiet between events; Bun's 10s idle timeout cuts them.
    idleTimeout: 0,
  });

  return {
    host: config.host,
    port: server.port ?? config.port,
    apiToken: config.apiToken,
    tokenGenerated: config.tokenGenerated,
    ready: sessions.ready,
    sessions: sessions.sessions,
    handler,
    async stop(): Promise<void> {
      await sessions.ready;
      await server.stop(true);
    },
  };
}
