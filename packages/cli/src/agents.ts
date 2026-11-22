import type {
  Agent,
  CoreRuntime,
  Deps,
  HistoryItem,
  RunOptions,
  RunResult,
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

type Options = {
  cwd?: string;
  approve: (request: { command: string; cwd: string }) => Promise<boolean>;
  authFile?: string;
  baseUrl?: string;
};

export function createAgentDeps(options: Options, runtime: CoreRuntime): Deps {
  const credentials = createTokenSource(options.authFile ?? defaultAuthFile());
  return {
    model: {
      streamTurn: (request) =>
        requestTurn({ ...request, baseUrl: options.baseUrl }),
    },
    credentials,
    models: {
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
    tools: [...runtime.tools],
    instructions: runtime.instructions,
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
  };

  return {
    agent,
    reload() {
      pending = true;
    },
  };
}
