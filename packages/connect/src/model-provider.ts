import { MorseError, type TurnOutput, type TurnRequest } from "@morse/core";
import { adapterFor } from "./protocols";
import { type DiscoveredModel } from "./domain";
import type { ConnectManager } from "./types";

function createConnectModelProvider(manager: ConnectManager): {
  streamTurn(request: TurnRequest): Promise<TurnOutput>;
} {
  return {
    async streamTurn(request) {
      if (manager.agentSelection().keyId === undefined) {
        throw new MorseError("provider", "a connect key is required");
      }
      const remote = manager.remoteDeps();
      if (remote === undefined)
        throw new MorseError("provider", "connect backend is unavailable");
      const credential = await remote.credentials.access();
      const definition = manager.definitionFor(
        String(manager.agentSelection().modelRef ?? "").split("/")[0] ?? "",
      );
      return adapterFor(definition.protocol).streamTurn({
        request,
        provider: definition,
        model: connectDiscoveredModel(manager),
        externalId: request.model.slug,
        secret: credential.bearer,
      });
    },
  };
}

function connectDiscoveredModel(manager: ConnectManager): DiscoveredModel {
  const slug = manager.agentSelection().modelRef ?? "";
  return {
    externalId: slug.split("/").slice(1).join("/") || slug,
    displayName: slug.split("/").slice(1).join("/") || slug,
    contextWindow: 1_000_000,
    reasoningLevels: [],
    priority: 1,
    supportedInApi: true,
  };
}

export { createConnectModelProvider };
