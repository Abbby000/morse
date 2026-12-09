import type {
  Agent,
  CoreRuntime,
  Deps,
  HistoryItem,
  RunOptions,
  RunResult,
  OutputStore,
  ToolEntry,
  WorldModel,
} from "@morse/core";
import {
  constraintPep,
  createOutputStore,
  createWorldModel,
} from "@morse/core";
import {
  CODE_WORKSPACE_PACK,
  factsForAction as worldFactsForAction,
} from "@morse/ontology";
import {
  createTokenSource,
  defaultAuthFile,
  fetchModels,
  requestTurn,
} from "@morse/adapters-codex";
import { cliToolGrants, composeCli } from "./compose";
import {
  nodeFileSystem,
  resolveShell,
  spawnCommandRunner,
} from "@morse/adapters-local";
import type { SessionStore } from "@morse/core";
import {
  connectDeps,
  stableConnectDeps,
  type ConnectManager,
  type RemoteDeps,
} from "@morse/connect";

type Options = {
  cwd?: string;
  approve: (request: { command: string; cwd: string }) => Promise<boolean>;
  authFile?: string;
  baseUrl?: string;
  connect?: ConnectManager;
  remote?: RemoteDeps;
  sessionStore?: SessionStore;
  outputStore?: OutputStore;
  tools?: readonly ToolEntry[];
  worldModel?: WorldModel;
};

export function createAgentDeps(options: Options, runtime: CoreRuntime): Deps {
  const stable =
    options.connect === undefined
      ? undefined
      : stableConnectDeps(options.connect);
  const remote: RemoteDeps | undefined =
    options.remote ?? stable ?? connectDeps(options.connect);
  const credentials =
    remote?.credentials ??
    createTokenSource(options.authFile ?? defaultAuthFile());
  const tools = options.tools ?? [...runtime.tools];
  const composition = composeCli(cliToolGrants(tools.map((tool) => tool.name)));
  const worldModel = options.worldModel ?? createWorldModel();
  const allowBase: NonNullable<Deps["pep"]> = {
    evaluate: (input) => ({
      actionId: input.action.id,
      capability: input.action.capability,
      decision: { allow: true, mode: input.mode, reason: "base allows" },
    }),
  };
  // The capability registry already gates which host tools may run.
  // Annotation stays off so host-provided tools are not denied for
  // lacking a pack entry. Explicit typed rules still deny here.
  const pep = constraintPep(allowBase, [CODE_WORKSPACE_PACK], {
    requireAnnotation: false,
    factsForAction: (action, input) =>
      worldFactsForAction(worldModel, action, input.cwd),
  });
  return {
    model: remote?.model ?? {
      streamTurn: (request) =>
        requestTurn({ ...request, baseUrl: options.baseUrl }),
    },
    credentials,
    models: remote?.models ?? {
      list: () => fetchModels(credentials, options.baseUrl),
    },
    fs: nodeFileSystem(),
    shell: spawnCommandRunner(composition.sandbox),
    shellKind: resolveShell(),
    approval: {
      approve: (request) =>
        options.approve({
          command: request.command,
          cwd: request.cwd || options.cwd || process.cwd(),
        }),
    },
    tools,
    capabilities: composition.capabilities,
    sandbox: composition.sandbox,
    instructions: runtime.instructions,
    sessionStore: options.sessionStore,
    outputStore: options.outputStore ?? createOutputStore(),
    worldModel,
    pep,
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
