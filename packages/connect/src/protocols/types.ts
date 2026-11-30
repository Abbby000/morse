import type { ProviderId, TurnRequest, TurnOutput } from "@morse/core";
import type { AuthStyle, DiscoveredModel, ProviderProtocol } from "../domain";

export type ProviderDefinition = {
  readonly id: ProviderId;
  readonly label: string;
  readonly protocol: ProviderProtocol;
  readonly auth: AuthStyle;
  readonly baseUrl: string;
  readonly modelsPath: string;
  readonly chatPath: string;
  readonly aliases: readonly string[];
  readonly keyHelpUrl: string;
  /** Used when the provider grants free access without a user key. */
  readonly defaultSecret?: string;
  /** Restricts the catalog to models the default secret can use. */
  readonly defaultModelPattern?: RegExp;
};

export type RoutedTurnRequest = {
  readonly request: TurnRequest;
  readonly provider: ProviderDefinition;
  readonly model: DiscoveredModel;
  readonly externalId: string;
  readonly secret: string;
};

export interface ProviderAdapter {
  readonly protocol: ProviderProtocol;
  fetchModels(
    provider: ProviderDefinition,
    secret: string,
    signal?: AbortSignal,
  ): Promise<readonly DiscoveredModel[]>;
  streamTurn(input: RoutedTurnRequest): Promise<TurnOutput>;
}
