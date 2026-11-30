import { MorseError } from "./errors";
import type { ModelInfo } from "../ports/model";

export type { ModelInfo } from "../ports/model";

/** Review-specialized models are not general coding models. */
const REVIEW_SLUG = /review/;

function generalModels(models: readonly ModelInfo[]): readonly ModelInfo[] {
  return models.filter(
    (model) => model.supportedInApi && !REVIEW_SLUG.test(model.slug),
  );
}

export function pickDefault(models: readonly ModelInfo[]): ModelInfo {
  const usable = generalModels(models);
  if (usable.length === 0) {
    throw new MorseError(
      "provider",
      "the model catalog exposes no models for this account",
    );
  }
  return usable.reduce((best, model) =>
    model.priority > best.priority ? model : best,
  );
}

export function resolveModel(
  models: readonly ModelInfo[],
  slug?: string,
): ModelInfo {
  const requested = slug?.trim();
  if (!requested) return pickDefault(models);
  const exact = models.find((model) => model.slug === requested);
  if (exact) return exact;
  const matches = models.filter((model) => model.slug.includes(requested));
  if (matches.length === 0) {
    throw new MorseError(
      "provider",
      `unknown model "${requested}". Available: ${models.map((model) => model.slug).join(", ")}`,
    );
  }
  const general = generalModels(matches);
  if (general.length === 0) return matches[0]!;
  return general.reduce((best, model) =>
    model.priority > best.priority ? model : best,
  );
}

export function contextBudget(model: ModelInfo, headroom = 8000): number {
  if (model.autoCompactTokenLimit !== null) return model.autoCompactTokenLimit;
  const safeHeadroom = Math.max(0, headroom);
  const margin = Math.min(safeHeadroom, Math.floor(model.contextWindow * 0.1));
  return Math.max(0, model.contextWindow - margin);
}

export type ModelSummary = {
  slug: string;
  displayName: string;
  contextWindow: number;
  reasoningLevels: readonly string[];
};
