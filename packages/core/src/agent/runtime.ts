import { watch } from "node:fs";
import { join } from "node:path";
import type { ShellKind } from "../ports/runner";
import { baseInstructions } from "./instructions";
import { defineTool, TOOLS, type ToolEntry } from "../tools/index";
import type { Tool } from "./types";

export type CoreRuntime = {
  tools: readonly ToolEntry[];
  instructions: (shell: ShellKind) => string;
  version: number;
};

export function createCoreRuntime(): CoreRuntime {
  return {
    tools: TOOLS,
    instructions: baseInstructions,
    version: 0,
  };
}

const TOOL_EXPORTS: Record<string, string> = {
  read: "readTool",
  edit: "editTool",
  bash: "bashTool",
  list: "listTool",
  write: "writeTool",
  search: "searchTool",
  expand: "expandTool",
};

const lastReloaded = new Map<string, number>();

function recentlyReloaded(name: string): boolean {
  const now = Date.now();
  if (now - (lastReloaded.get(name) ?? 0) < 250) return true;
  lastReloaded.set(name, now);
  return false;
}

export type SourceWatcher = (
  directory: string,
  onChange: (filename: string) => void,
) => () => void;

const nodeSourceWatcher: SourceWatcher = (directory, onChange) => {
  const watcher = watch(directory, { recursive: true }, (_event, filename) => {
    if (filename) onChange(filename);
  });
  return () => watcher.close();
};

/** Watches the core sources and swaps changed modules into `runtime`. */
export function startCoreRuntimeReload(
  runtime: CoreRuntime,
  onReload: (what: string) => void,
  watchSources: SourceWatcher = nodeSourceWatcher,
): () => void {
  const sourceDir = join(import.meta.dir, "..");
  try {
    return watchSources(sourceDir, (filename) => {
      void reloadCoreRuntime(runtime, filename.replace(/\\/g, "/"), onReload);
    });
  } catch (cause) {
    onReload(`hot reload unavailable: ${String(cause)}`);
    return () => {};
  }
}

export async function reloadCoreRuntime(
  runtime: CoreRuntime,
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
      const instructions = module["baseInstructions"];
      if (typeof instructions !== "function") return false;
      runtime.instructions = instructions as CoreRuntime["instructions"];
    } else if (name.startsWith("tools/") && base.endsWith(".ts")) {
      const toolName = base.slice(0, -".ts".length);
      const exportName = TOOL_EXPORTS[toolName];
      if (!exportName) return false;
      const module = (await import(
        `../tools/${toolName}.ts?v=${version}`
      )) as Record<string, unknown>;
      const tool = module[exportName] as Tool<unknown>;
      if (!tool) return false;
      const rebuilt = defineTool(tool);
      runtime.tools = runtime.tools.map((entry) =>
        entry.name === rebuilt.name ? rebuilt : entry,
      );
      runtime.version += 1;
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
