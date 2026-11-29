import type {
  ModelCatalog,
  ModelInfo,
  ModelProvider,
  TurnOutput,
  TurnRequest,
} from "@morse/core";
import {
  createConnectModelProvider,
  type ConnectManager,
} from "@morse/connect";

export type { ModelCatalog, ModelInfo, ModelProvider, TurnOutput, TurnRequest };
export { createConnectModelProvider };
export function connectModelCatalog(manager: ConnectManager): ModelCatalog {
  return {
    async list(): Promise<readonly ModelInfo[]> {
      const remote = manager.remoteDeps();
      return remote === undefined ? [] : remote.models.list();
    },
  };
}
