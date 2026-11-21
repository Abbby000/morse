import { watch } from "node:fs";
import { join } from "node:path";
import { MorseError } from "./errors";
import { baseInstructions } from "./instructions";
import { TOOLS } from "./tools/index";
import type { CredentialSource } from "../ports/credentials";
import type { FileSystem } from "../ports/fs";
import type { ModelInfo, TurnRequest, TurnOutput } from "../ports/model";
import type { CommandRunner, ShellKind } from "../ports/runner";
import type { Tool, ToolResult } from "./types";

type RequestTurn = (request: TurnRequest) => Promise<TurnOutput>;
type FetchModels = (
  credentials: CredentialSource,
  baseUrl?: string,
) => Promise<readonly ModelInfo[]>;
type CreateCredentials = (authFile: string) => CredentialSource;

/** The parts of the system the composition root can install at runtime. */
export type AdapterParts = {
  requestTurn: RequestTurn;
  fetchModels: FetchModels;
  createCredentials: CreateCredentials;
  defaultAuthFile: () => string;
  fs: FileSystem;
  shell: CommandRunner;
  shellKind: ShellKind;
};

function missing<T>(name: string): T {
  return (() => {
    throw new MorseError("provider", `no ${name} adapter is configured`);
  }) as T;
}

const missingFs: FileSystem = {
  readFile: missing("filesystem read"),
  writeFile: missing("filesystem write"),
  lstat: missing("filesystem stat"),
  readdir: missing("filesystem directory listing"),
  realpath: missing("filesystem link resolution"),
  join: missing("filesystem path join"),
};

/** Runtime slots the host fills from adapter packages. */
export const hot = {
  requestTurn: missing<RequestTurn>("model"),
  fetchModels: missing<FetchModels>("model catalog"),
  createCredentials: missing<CreateCredentials>("credentials"),
  defaultAuthFile: missing<() => string>("credential path"),
  fs: missingFs,
  shell: {
    run: missing<
      (
        command: string,
        options: Parameters<CommandRunner["run"]>[1],
      ) => Promise<ToolResult>
    >("command runner"),
  } satisfies CommandRunner,
  shellKind: "powershell" as ShellKind,
  tools: TOOLS as readonly Tool[],
  instructions: baseInstructions,
  toolsVersion: 0,
};

/** Installs the adapters chosen by the composition root. */
export function configureAdapters(parts: Partial<AdapterParts>): void {
  if (parts.requestTurn) hot.requestTurn = parts.requestTurn;
  if (parts.fetchModels) hot.fetchModels = parts.fetchModels;
  if (parts.createCredentials) hot.createCredentials = parts.createCredentials;
  if (parts.defaultAuthFile) hot.defaultAuthFile = parts.defaultAuthFile;
  if (parts.fs) hot.fs = parts.fs;
  if (parts.shell) hot.shell = parts.shell;
  if (parts.shellKind) hot.shellKind = parts.shellKind;
}

export type HotParts = typeof hot;

const TOOL_EXPORTS: Record<string, string> = {
  read: "readTool",
  edit: "editTool",
  bash: "bashTool",
  list: "listTool",
  write: "writeTool",
};

const lastReloaded = new Map<string, number>();

function recentlyReloaded(name: string): boolean {
  const now = Date.now();
  if (now - (lastReloaded.get(name) ?? 0) < 250) return true;
  lastReloaded.set(name, now);
  return false;
}

/** Watches the core sources and swaps in the changed modules. */
export function startHotReload(onReload: (what: string) => void): () => void {
  const sourceDir = join(import.meta.dir, "..");
  let watcher: ReturnType<typeof watch>;
  try {
    watcher = watch(sourceDir, { recursive: true }, (_event, filename) => {
      if (!filename) return;
      void reloadModule(filename.replace(/\\/g, "/"), onReload);
    });
  } catch (cause) {
    onReload(`hot reload unavailable: ${String(cause)}`);
    return () => {};
  }
  return () => watcher.close();
}

export async function reloadModule(
  name: string,
  onReload: (what: string) => void,
): Promise<boolean> {
  if (name.includes(".test.")) return false;
  if (recentlyReloaded(name)) return false;
  const version = Date.now();
  const base = name.slice(name.lastIndexOf("/") + 1);
  try {
    if (base === "instructions.ts") {
      const module = (await import(`./instructions.ts?v=${version}`)) as Record<
        string,
        unknown
      >;
      hot.instructions = module["baseInstructions"] as typeof hot.instructions;
    } else if (name.startsWith("tools/") && base.endsWith(".ts")) {
      const toolName = base.slice(0, -".ts".length);
      const exportName = TOOL_EXPORTS[toolName];
      if (!exportName) return false;
      const index = (await import("./tools/index.ts")) as Record<
        string,
        unknown
      >;
      const module = (await import(
        `./tools/${toolName}.ts?v=${version}`
      )) as Record<string, unknown>;
      const defineTool = index["defineTool"] as (tool: Tool) => Tool;
      const tool = module[exportName] as Tool;
      if (!defineTool || !tool) return false;
      const rebuilt = defineTool(tool);
      hot.tools = hot.tools.map((entry) =>
        entry.name === rebuilt.name ? rebuilt : entry,
      );
      hot.toolsVersion += 1;
    } else {
      return false;
    }
    onReload(name);
    return true;
  } catch (cause) {
    onReload(`${name} failed to reload: ${String(cause)}`);
    return false;
  }
}
