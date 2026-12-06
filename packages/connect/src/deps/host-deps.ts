import type { ConnectManager, RemoteDeps } from "../types";

export function connectDeps(
  manager: ConnectManager | undefined,
): RemoteDeps | undefined {
  return manager?.remoteDeps();
}
