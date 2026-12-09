import { mkdir, readdir, realpath, rm, stat } from "node:fs/promises";
import { join } from "node:path";
import {
  createAgent,
  createWorldModel,
  resolveInside,
  type Agent,
  type CoreRuntime,
  type Deps,
  type SessionStore,
} from "@morse/core";
import {
  CODE_WORKSPACE_PACK,
  constraintPep,
  factsForAction as ontologyFactsForAction,
} from "@morse/core/ontology";
import {
  createFileSessionStore,
  nodeFileSystem,
  resolveShell,
  spawnCommandRunner,
} from "@morse/adapters-local";
import { composeServer, serverToolGrants } from "./compose";
import type {
  DirectoryResult,
  NewSession,
  ServerConfig,
  ServerSessions,
  SessionEntry,
} from "./types";

export function createServerSessions(
  config: ServerConfig,
  runtime: CoreRuntime,
): ServerSessions {
  const sessions = new Map<string, SessionEntry>();
  const serverComposition = composeServer(
    serverToolGrants(runtime.tools.map((tool) => tool.name)),
  );

  async function restoreSessions(): Promise<void> {
    if (config.sessionDir === undefined) return;
    let names: string[];
    try {
      names = await readdir(config.sessionDir);
    } catch {
      return;
    }
    for (const name of names) {
      if (!name.endsWith(".json")) continue;
      const id = name.slice(0, -".json".length);
      const store = createFileSessionStore(join(config.sessionDir, name));
      const checkpoint = await store.load();
      if (checkpoint === null) continue;
      const cwd =
        typeof checkpoint.cwd === "string" ? checkpoint.cwd : config.root;
      const directory = await sessionDirectory(cwd);
      if (!directory.ok) continue;
      const agent = buildAgent({
        id,
        cwd: directory.path,
        model: checkpoint.model,
        effort: checkpoint.effort,
      });
      await agent.restore().catch(() => false);
      const entry: SessionEntry = {
        id,
        cwd: directory.path,
        model: checkpoint.model,
        effort: checkpoint.effort,
        agent,
        runs: new Set(),
        subscribers: new Set(),
        bufferedEvents: [],
      };
      sessions.set(id, entry);
    }
  }

  const ready = restoreSessions();

  async function sessionDirectory(
    requested: unknown,
  ): Promise<DirectoryResult> {
    if (requested === undefined) {
      return { ok: true, path: config.root };
    }
    if (typeof requested !== "string" || requested.trim() === "") {
      return { ok: false, error: "cwd must be a non-empty string" };
    }
    const inside = await resolveInside(config.root, requested);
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
    if (config.sessionDir === undefined) return undefined;
    return join(config.sessionDir, `${id}.json`);
  }

  function sessionCheckpointDir(id: string): string | undefined {
    if (config.sessionDir === undefined) return undefined;
    return join(config.sessionDir, ".checkpoints", id);
  }

  function openStore(id: string): SessionStore | undefined {
    const storePath = sessionStorePath(id);
    const checkpointDir = sessionCheckpointDir(id);
    if (storePath === undefined || checkpointDir === undefined)
      return undefined;
    return createFileSessionStore(storePath, checkpointDir);
  }

  function buildAgent(session: NewSession & { id: string }): Agent {
    const baseStore = openStore(session.id);
    const sessionStore: SessionStore | undefined = baseStore
      ? {
          async save(checkpoint) {
            return baseStore.save({
              ...checkpoint,
              cwd: session.cwd,
              model: session.model,
              effort: session.effort,
            });
          },
          load: (id?: string) => baseStore.load(id),
          list: () => baseStore.list?.() ?? Promise.resolve([]),
          prune: (keep?: number) =>
            baseStore.prune?.(keep) ?? Promise.resolve(0),
        }
      : undefined;
    const worldModel = createWorldModel();
    const allowBase: NonNullable<Deps["pep"]> = {
      evaluate: (input) => ({
        actionId: input.action.id,
        capability: input.action.capability,
        decision: { allow: true, mode: input.mode, reason: "base allows" },
      }),
    };
    const pep = constraintPep(allowBase, [CODE_WORKSPACE_PACK], {
      // The capability registry gates tool availability before the PEP, so
      // annotation is redundant for host tools. Typed rules still deny.
      requireAnnotation: false,
      factsForAction: (action, input) =>
        ontologyFactsForAction(worldModel, action, input.cwd),
    });
    return createAgent({
      cwd: session.cwd,
      model: session.model,
      reasoning: session.effort ? { effort: session.effort } : undefined,
      deps: {
        model: config.remote.model,
        credentials: config.remote.credentials,
        models: config.remote.models,
        fs: nodeFileSystem(),
        shell: spawnCommandRunner(serverComposition.sandbox),
        shellKind: resolveShell(),
        approval: {
          approve: (request) =>
            config.approve({
              command: request.command,
              cwd: request.cwd || session.cwd,
            }),
        },
        tools: runtime.tools,
        capabilities: serverComposition.capabilities,
        sandbox: serverComposition.sandbox,
        instructions: runtime.instructions,
        sessionStore,
        worldModel,
        pep,
      },
    });
  }

  async function create(input: NewSession): Promise<SessionEntry> {
    const id = crypto.randomUUID();
    const entry: SessionEntry = {
      id,
      cwd: input.cwd,
      model: input.model,
      effort: input.effort,
      agent: buildAgent({ id, ...input }),
      runs: new Set(),
      subscribers: new Set(),
      bufferedEvents: [],
    };
    sessions.set(id, entry);
    if (config.sessionDir !== undefined) {
      await mkdir(config.sessionDir, { recursive: true });
      const store = openStore(id);
      await store?.save({
        version: 1,
        id,
        createdAt: new Date().toISOString(),
        history: [],
        cwd: input.cwd,
        model: input.model,
        effort: input.effort,
      });
    }
    return entry;
  }

  async function remove(id: string): Promise<void> {
    const removed = sessions.get(id);
    sessions.delete(id);
    if (removed !== undefined) {
      for (const run of removed.runs) run.abort();
      for (const subscriber of removed.subscribers) subscriber.close();
    }
    const storePath = sessionStorePath(id);
    const checkpointDir = sessionCheckpointDir(id);
    if (storePath !== undefined) await rm(storePath, { force: true });
    if (checkpointDir !== undefined) {
      await rm(checkpointDir, { recursive: true, force: true });
    }
  }

  async function prune(id: string, keep: number): Promise<number> {
    const store = openStore(id);
    if (store === undefined) return 0;
    return (await store.prune?.(keep)) ?? 0;
  }

  return {
    sessions,
    ready,
    directory: sessionDirectory,
    create,
    remove,
    prune,
  };
}
