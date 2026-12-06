import type { RemoteDeps } from "../types";

export function stableConnectDeps(manager: {
  remoteDeps(): RemoteDeps | undefined;
  stableProvider?: () => {
    streamTurn: RemoteDeps["model"]["streamTurn"];
    list: RemoteDeps["models"]["list"];
  };
}): RemoteDeps | undefined {
  const base = manager.remoteDeps();
  if (base === undefined || manager.stableProvider === undefined)
    return undefined;
  const stable = manager.stableProvider();
  return { ...base, model: stable, models: stable };
}
