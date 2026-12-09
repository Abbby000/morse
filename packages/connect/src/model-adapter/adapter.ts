import { MorseError } from "@morse/protocol";
import type { ModelInfo, TurnOutput } from "@morse/core";
import { modelRefOf, toModelInfo } from "../domain";
import { adapterFor } from "../protocols";
import { createShadowRouter } from "./shadow";
import type { StableProvider, StableProviderOptions } from "./types";

export function createStableProvider(
  options: StableProviderOptions,
): StableProvider {
  const adapterForProtocol = options.adapters ?? adapterFor;
  const shadow =
    options.shadow === undefined
      ? undefined
      : createShadowRouter({
          incumbent: options.route,
          candidate: options.shadow.candidate,
          enabled: options.shadow.enabled,
        });
  const selectRoute = shadow?.select ?? options.route;

  return {
    ...(shadow === undefined ? {} : { shadowPicks: shadow.picks }),
    async streamTurn(request): Promise<TurnOutput> {
      const route = selectRoute(request);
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
