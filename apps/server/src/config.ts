import { resolve } from "node:path";
import {
  createTokenSource,
  defaultAuthFile,
  fetchModels,
  requestTurn,
} from "@morse/adapters-codex";
import {
  connectDeps,
  stableConnectDeps,
  type RemoteDeps,
} from "@morse/connect";
import type { ServerConfig, ServerOptions } from "./types";

export function resolveServerConfig(options: ServerOptions): ServerConfig {
  const host = options.host ?? process.env["MORSE_HOST"] ?? "127.0.0.1";
  const port = options.port ?? Number(process.env["MORSE_PORT"] ?? 4123);
  const root = resolve(options.cwd ?? process.cwd());
  const authFile = options.authFile ?? defaultAuthFile();
  const baseUrl = options.baseUrl;
  const providedToken = options.apiToken ?? process.env["MORSE_API_TOKEN"];
  const tokenGenerated =
    providedToken === undefined || providedToken.trim() === "";
  const apiToken = tokenGenerated ? crypto.randomUUID() : providedToken;
  const envSessionDir = process.env["MORSE_SESSION_DIR"];
  const sessionDir = options.sessionDir
    ? resolve(options.sessionDir)
    : envSessionDir
      ? resolve(envSessionDir)
      : undefined;
  const approve = options.approve ?? (async () => false);
  const stableRemote =
    options.connect === undefined
      ? undefined
      : stableConnectDeps(options.connect);
  const suppliedRemote = stableRemote ?? connectDeps(options.connect);
  const credentials =
    suppliedRemote?.credentials ?? createTokenSource(authFile);
  const remote: RemoteDeps = suppliedRemote ?? {
    model: {
      streamTurn: (request) => requestTurn({ ...request, baseUrl }),
    },
    credentials,
    models: { list: () => fetchModels(credentials, baseUrl) },
  };

  return {
    host,
    port,
    root,
    apiToken,
    tokenGenerated,
    sessionDir,
    approve,
    remote,
  };
}
