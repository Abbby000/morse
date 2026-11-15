import { watch } from "node:fs";
import { join } from "node:path";
import { baseInstructions } from "./instructions";
import { fetchModels } from "./models";
import { requestTurn } from "./provider";
import { TOOLS } from "./tools/index";
import type { Tool } from "./types";

/**
 * The parts of the core that can be replaced while the process keeps running.
 *
 * The values are read through this object at call time, so replacing a
 * function here changes the behavior of a running agent. The object identity
 * never changes, which is what keeps a reloaded module connected to the code
 * that is already running.
 */
export const hot = {
  requestTurn,
  fetchModels,
  tools: TOOLS as readonly Tool[],
  instructions: baseInstructions,
  toolsVersion: 0,
};

export type HotParts = typeof hot;

const TOOL_EXPORTS: Record<string, string> = {
  read: "readTool",
  edit: "editTool",
  bash: "bashTool",
  list: "listTool",
};

const lastReloaded = new Map<string, number>();

/** One save can produce several filesystem events. Reload once. */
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
    if (base === "provider.ts") {
      const module = (await import(`./provider.ts?v=${version}`)) as Record<
        string,
        unknown
      >;
      hot.requestTurn = module["requestTurn"] as typeof hot.requestTurn;
    } else if (base === "models.ts") {
      const module = (await import(`./models.ts?v=${version}`)) as Record<
        string,
        unknown
      >;
      hot.fetchModels = module["fetchModels"] as typeof hot.fetchModels;
    } else if (base === "instructions.ts") {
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
