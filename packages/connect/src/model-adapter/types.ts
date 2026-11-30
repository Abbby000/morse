import type { ModelCatalog, ModelProvider, TurnRequest } from "@morse/core";
import type { DiscoveredModel } from "../domain";
import type { ProviderAdapter, ProviderDefinition } from "../protocols";

export type StableRoute = {
  readonly definition: ProviderDefinition;
  readonly model: DiscoveredModel;
  readonly externalId: string;
  readonly secret: string;
};

export type StableProvider = ModelProvider & ModelCatalog;

export type StableProviderOptions = {
  readonly definitions: readonly ProviderDefinition[];
  readonly route: (request: TurnRequest) => StableRoute | null;
  readonly secret: (definition: ProviderDefinition) => string;
  readonly models: (
    definition: ProviderDefinition,
    secret: string,
    signal?: AbortSignal,
  ) => Promise<readonly DiscoveredModel[]>;
  readonly adapters?: (
    protocol: ProviderDefinition["protocol"],
  ) => ProviderAdapter;
};
