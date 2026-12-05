import type { AppState, Effect } from "../types";

export type EffectBatch = {
  readonly pending: readonly Effect[];
  readonly remaining: readonly Effect[];
};

export function withEffect(state: AppState, effect: Effect): AppState {
  return { ...state, effects: [...state.effects, effect] };
}

export function takeEffects(
  effects: readonly Effect[],
  count: number,
): EffectBatch {
  const take = Math.max(0, Math.min(effects.length, count));
  return {
    pending: effects.slice(0, take),
    remaining: effects.slice(take),
  };
}
