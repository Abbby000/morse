import { MorseError, type ModelInfo, type TurnOutput } from "@morse/core";
import { modelRefOf, toModelInfo } from "../domain";
import { adapterFor } from "../protocols";
import type { StableProvider, StableProviderOptions } from "./types";

export function createStableProvider(
  options: StableProviderOptions,
): StableProvider {
  const adapterForProtocol = options.adapters ?? adapterFor;

  return {
    async streamTurn(request): Promise<TurnOutput> {
      const route = options.route(request);
      if (route === null) {
        throw new MorseError(
          "provider",
          "no stable provider route for this turn",
        );
      }
      const adapter = adapterForProtocol(route.definition.protocol);
      return adapter.streamTurn({
        request,
        provider: route.definition,
        model: route.model,
        externalId: route.externalId,
        secret: route.secret,
      });
    },
    async list(): Promise<readonly ModelInfo[]> {
      const groups = await Promise.all(
        options.definitions.map(async (definition) => {
          const secret = options.secret(definition);
          const models = await options.models(definition, secret);
          return models.map((model) =>
            toModelInfo(modelRefOf(definition.id, model.externalId), model),
          );
        }),
      );
      return groups.flat();
    },
  };
}
