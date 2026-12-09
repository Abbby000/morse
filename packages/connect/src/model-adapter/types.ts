import type { ModelCatalog, ModelProvider, TurnRequest } from "@morse/core";
import type { DiscoveredModel } from "../domain";
import type { ProviderAdapter, ProviderDefinition } from "../protocols";

export type StableRoute = {
  readonly definition: ProviderDefinition;
  readonly model: DiscoveredModel;
  readonly externalId: string;
  readonly secret: string;
};

/** Picks a route for a turn, or null when none fits. */
export type RouteSelector = (request: TurnRequest) => StableRoute | null;

/** Route identity that is safe to log. It never includes the secret. */
export type RouteSummary = {
  readonly provider: string;
  readonly model: string;
};

export type ShadowPick = {
  /** What the candidate would have chosen, or null when it had no route. */
  readonly candidate: RouteSummary | null;
  /** What actually ran. */
  readonly executed: RouteSummary | null;
  /** Set when the candidate threw. The real run is unaffected. */
  readonly candidateError?: string;
};

export type StableProvider = ModelProvider &
  ModelCatalog & {
    /** Recorded shadow comparisons. Present only when shadow is configured. */
    readonly shadowPicks?: () => readonly ShadowPick[];
  };

export type StableProviderOptions = {
  readonly definitions: readonly ProviderDefinition[];
  readonly route: RouteSelector;
  readonly secret: (definition: ProviderDefinition) => string;
  readonly models: (
    definition: ProviderDefinition,
    secret: string,
    signal?: AbortSignal,
  ) => Promise<readonly DiscoveredModel[]>;
  readonly adapters?: (
    protocol: ProviderDefinition["protocol"],
  ) => ProviderAdapter;
  /**
   * Shadow routing experiment. The candidate selection runs beside the real
   * route and its picks are recorded, but the real route still executes.
   * A host that needs a hot switch composes `createShadowRouter` itself and
   * passes `route: router.select`.
   */
  readonly shadow?: {
    readonly candidate: RouteSelector;
    readonly enabled?: boolean;
  };
};
