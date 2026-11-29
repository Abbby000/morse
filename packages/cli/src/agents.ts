import type {
  Agent,
  CoreRuntime,
  Deps,
  HistoryItem,
  RunOptions,
  RunResult,
  ToolEntry,
} from "@morse/core";
import {
  createTokenSource,
  defaultAuthFile,
  fetchModels,
  requestTurn,
} from "@morse/adapters-codex";
import {
  nodeFileSystem,
  resolveShell,
  spawnCommandRunner,
} from "@morse/adapters-local";
import { createConnectModelProvider } from "@morse/adapters-connect";
import type { RemoteDeps } from "./connect";

import type { SessionStore } from "@morse/core";
import type { ConnectManager } from "@morse/connect";

type Options = {
  cwd?: string;
  approve: (request: { command: string; cwd: string }) => Promise<boolean>;
  authFile?: string;
  baseUrl?: string;
  connect?: ConnectManager;
  remote?: RemoteDeps;
  sessionStore?: SessionStore;
  tools?: readonly ToolEntry[];
};

function connectDeps(
  options: Options,
): Pick<Deps, "model" | "credentials" | "models"> | undefined {
  if (options.remote !== undefined) return undefined;
  const manager = options.connect;
  if (manager === undefined) return undefined;
  return {
    model: createConnectModelProvider(manager),
    credentials: {
      access: async () => manager.remoteDeps()!.credentials.access(),
      invalidate: async () => manager.remoteDeps()!.credentials.invalidate(),
    },
    models: { list: () => manager.remoteDeps()!.models.list() },
  };
}

export function createAgentDeps(options: Options, runtime: CoreRuntime): Deps {
  const connectDepsValue = connectDeps(options);
  const credentials =
    options.remote?.credentials ??
    connectDepsValue?.credentials ??
    createTokenSource(options.authFile ?? defaultAuthFile());
  return {
    model: options.remote?.model ??
      connectDepsValue?.model ?? {
        streamTurn: (request) =>
          requestTurn({ ...request, baseUrl: options.baseUrl }),
      },
    credentials,
    models: options.remote?.models ??
      connectDepsValue?.models ?? {
        list: () => fetchModels(credentials, options.baseUrl),
      },
    fs: nodeFileSystem(),
    shell: spawnCommandRunner(),
    shellKind: resolveShell(),
    approval: {
      approve: (request) =>
        options.approve({
          command: request.command,
          cwd: request.cwd || options.cwd || process.cwd(),
        }),
    },
    tools: options.tools ?? [...runtime.tools],
    instructions: runtime.instructions,
    sessionStore: options.sessionStore,
  };
}

export type ReloadableAgent = {
  agent: Agent;
  reload(): void;
};

export function createReloadableAgent(build: () => Agent): ReloadableAgent {
  let current = build();
  let pending = false;
  let activeRun = false;

  function applyPending(): void {
    if (!pending || activeRun) return;
    pending = false;
    const history = current.snapshot();
    current = build();
    current.resume(history);
  }

  const agent: Agent = {
    async run(prompt: string, options?: RunOptions): Promise<RunResult> {
      if (activeRun) throw new Error("agent is already running");
      applyPending();
      activeRun = true;
      try {
        return await current.run(prompt, options);
      } finally {
        activeRun = false;
        applyPending();
      }
    },
    reset() {
      applyPending();
      current.reset();
    },
    resume(items: readonly HistoryItem[]) {
      applyPending();
      current.resume(items);
    },
    snapshot() {
      applyPending();
      return current.snapshot();
    },
    async checkpoint() {
      applyPending();
      return current.checkpoint();
    },
    async restore(id?: string) {
      applyPending();
      return current.restore(id);
    },
    async listCheckpoints() {
      applyPending();
      return current.listCheckpoints();
    },
  };

  return {
    agent,
    reload() {
      pending = true;
    },
  };
}
