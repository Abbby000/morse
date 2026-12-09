import { nodeFileSystem } from "./fs";
import { resolveShell } from "./platform";
import { spawnCommandRunner } from "./runner";

export { nodeFileSystem } from "./fs";
export {
  resolveShell,
  shellInvocation,
  _resetShellCacheForTests,
} from "./platform";
export { spawnCommandRunner } from "./runner";
export { createFileSessionStore } from "./session-store";
export { createSocketServer } from "./socket-server";
export {
  startSocketHost,
  type SocketHostDeps,
  type SocketHostEndpoint,
  type SocketHostHandle,
} from "./socket-host";

/** The local implementation of every environment adapter slot. */
export const localAdapter = {
  fs: nodeFileSystem(),
  shell: spawnCommandRunner(),
  shellKind: resolveShell(),
};
