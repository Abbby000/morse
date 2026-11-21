import { nodeFileSystem } from "./fs";
import { resolveShell } from "./platform";
import { spawnCommandRunner } from "./runner";

export { nodeFileSystem } from "./fs";
export { resolveShell, shellInvocation } from "./platform";
export { spawnCommandRunner } from "./runner";

/** The local implementation of every environment adapter slot. */
export const localAdapter = {
  fs: nodeFileSystem(),
  shell: spawnCommandRunner(),
  shellKind: resolveShell(),
};
