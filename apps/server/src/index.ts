import { createCoreRuntime } from "@morse/core";
import { resolveServerConfig } from "./config";
import { createRequestHandler } from "./router";
import { createServerSessions } from "./sessions";
import type { MorseServerHandle, ServerOptions } from "./types";

export type {
  EventSubscriber,
  MorseServerHandle,
  ServerOptions,
  SessionEntry,
} from "./types";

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

  const server = Bun.serve({
    hostname: config.host,
    port: config.port,
    fetch: handler,
    // SSE streams go quiet between events; Bun's 10s idle timeout cuts them.
    idleTimeout: 0,
  });

  return {
    host: config.host,
    port: config.port,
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
