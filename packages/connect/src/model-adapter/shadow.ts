/**
 * Routing shadow mode and its off switch (D-06).
 *
 * Shadow mode asks a candidate selector what it would route, records that
 * next to the route that actually ran, and returns the incumbent route
 * unchanged. Promotion reads the recorded diff. Execution never changes.
 *
 * The switch is checked on every call. While it is off, the candidate is not
 * called and nothing is recorded, so an experiment can be stopped without
 * paying its cost.
 */
import type {
  RouteSelector,
  RouteSummary,
  ShadowPick,
  StableRoute,
} from "./types";

export type ShadowRouter = {
  /** Pass as `route` to `createStableProvider`. */
  readonly select: RouteSelector;
  /** Recorded comparisons, oldest first. Empty while the switch is off. */
  readonly picks: () => readonly ShadowPick[];
  readonly enabled: () => boolean;
  setEnabled(enabled: boolean): void;
};

export function summarizeRoute(route: StableRoute | null): RouteSummary | null {
  return route === null
    ? null
    : { provider: String(route.definition.id), model: route.model.externalId };
}

export function createShadowRouter(options: {
  readonly incumbent: RouteSelector;
  readonly candidate: RouteSelector;
  /** Off by default: a shadow experiment is switched on deliberately. */
  readonly enabled?: boolean;
}): ShadowRouter {
  let enabled = options.enabled ?? false;
  const picks: ShadowPick[] = [];
  return {
    select(request) {
      const executed = options.incumbent(request);
      if (!enabled) return executed;
      let candidate: RouteSummary | null = null;
      let candidateError: string | undefined;
      try {
        candidate = summarizeRoute(options.candidate(request));
      } catch (cause) {
        candidateError = cause instanceof Error ? cause.message : String(cause);
      }
      picks.push({
        candidate,
        executed: summarizeRoute(executed),
        ...(candidateError === undefined ? {} : { candidateError }),
      });
      return executed;
    },
    picks: () => picks,
    enabled: () => enabled,
    setEnabled(next) {
      enabled = next;
    },
  };
}
