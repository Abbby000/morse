import { watch } from "node:fs";
import { join } from "node:path";
import { session } from "./classic/session";

/** How each swappable module is installed. */
type Module = Record<string, unknown>;
type Apply = (module: Module) => boolean;

const APPLY: Record<string, Apply> = {
  "format.ts": (module) => {
    const install = module["installStyle"] as (() => void) | undefined; // typed-ok: repo-owned hot reload modules export this installer shape
    if (!install) return false;
    install();
    return true;
  },
  "render.ts": (module) => {
    const next = module["render"] as typeof session.render | undefined; // typed-ok: repo-owned hot reload modules export this render shape
    if (!next) return false;
    session.render = next;
    return true;
  },
};

/** Loads a swappable module and applies its export. */
async function installModule(name: string, version: number): Promise<boolean> {
  const apply = APPLY[name];
  if (!apply) return false;
  const module = (await import(`./classic/${name}?v=${version}`)) as Module; // typed-ok: dynamic import results are treated as plain module records
  return apply(module);
}

const lastReloaded = new Map<string, number>();

/** One save can produce several filesystem events. Reload once. */
function recentlyReloaded(name: string): boolean {
  const now = Date.now();
  if (now - (lastReloaded.get(name) ?? 0) < 250) return true;
  lastReloaded.set(name, now);
  return false;
}

/**
 * Watches the CLI sources and swaps in the changed modules.
 *
 * The renderer is replaced, never restarted. The run state lives in the
 * session module, which is never reloaded, so the transcript keeps its turn
 * count and timing across a reload and nothing on screen is redrawn.
 */
export function startCliHotReload(
  onReload: (what: string) => void,
): () => void {
  const sourceDir = import.meta.dir;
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
  if (!APPLY[base]) {
    if (base.endsWith(".ts")) {
      onReload(`${base} changed, restart morse to pick it up`);
    }
    return false;
  }
  try {
    if (!(await installModule(base, version))) return false;
    onReload(name);
    return true;
  } catch (cause) {
    onReload(`${name} failed to reload: ${String(cause)}`);
    return false;
  }
}
