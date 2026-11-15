import { MorseError } from "./errors";
import { createTokenSource } from "./auth";
import { CLIENT_VERSION, CODEX_BASE_URL, defaultAuthFile } from "./platform";
import type { AbsolutePath } from "./types";
import type { TokenSource } from "./auth";

export type ModelInfo = {
  slug: string;
  displayName: string;
  contextWindow: number;
  autoCompactTokenLimit: number | null;
  baseInstructions: string;
  reasoningLevels: readonly string[];
  priority: number;
  supportedInApi: boolean;
};

type CatalogModel = {
  slug?: string;
  display_name?: string;
  context_window?: number;
  auto_compact_token_limit?: number | null;
  base_instructions?: string;
  supported_reasoning_levels?: Array<{ effort?: string }>;
  priority?: number;
  supported_in_api?: boolean;
};

export async function fetchModels(
  tokens: TokenSource,
  clientVersion: string,
  baseUrl: string = CODEX_BASE_URL,
): Promise<readonly ModelInfo[]> {
  const { bearer, account } = await tokens.access();
  const url = `${baseUrl}/models?client_version=${encodeURIComponent(clientVersion)}`;
  let response: Response;
  try {
    response = await fetch(url, {
      headers: {
        Authorization: `Bearer ${bearer}`,
        "ChatGPT-Account-ID": account,
      },
    });
  } catch (cause) {
    throw new MorseError(
      "network",
      `could not reach the Codex model catalog: ${String(cause)}`,
    );
  }
  if (response.status === 401) {
    throw new MorseError(
      "auth",
      'Codex login is not valid. Run "codex login" once.',
    );
  }
  if (!response.ok) {
    throw new MorseError(
      "provider",
      `model catalog request failed (${response.status})`,
    );
  }
  const body = (await response.json()) as { models?: CatalogModel[] };
  return (body.models ?? [])
    .filter((model) => typeof model.slug === "string" && model.slug.length > 0)
    .map((model) => ({
      slug: model.slug as string,
      displayName: model.display_name ?? (model.slug as string),
      contextWindow: model.context_window ?? 0,
      autoCompactTokenLimit: model.auto_compact_token_limit ?? null,
      baseInstructions: model.base_instructions ?? "",
      reasoningLevels: (model.supported_reasoning_levels ?? [])
        .map((level) => level.effort ?? "")
        .filter((effort) => effort.length > 0),
      priority: model.priority ?? 0,
      supportedInApi: model.supported_in_api ?? true,
    }));
}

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
      "the Codex catalog exposes no models for this account",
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
  if (!slug) return pickDefault(models);
  const exact = models.find((model) => model.slug === slug);
  if (exact) return exact;
  const matches = models.filter((model) => model.slug.includes(slug));
  if (matches.length === 0) {
    throw new MorseError(
      "provider",
      `unknown model "${slug}". Available: ${models.map((model) => model.slug).join(", ")}`,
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
  const margin = Math.min(headroom, Math.floor(model.contextWindow * 0.1));
  return Math.max(0, model.contextWindow - margin);
}

export type ModelSummary = {
  slug: string;
  displayName: string;
  contextWindow: number;
  reasoningLevels: readonly string[];
};

export async function listModels(
  authFile?: string,
  baseUrl?: string,
): Promise<readonly ModelSummary[]> {
  const source = createTokenSource(
    authFile ? (authFile as AbsolutePath) : defaultAuthFile(),
  );
  const models = await fetchModels(source, CLIENT_VERSION, baseUrl);
  return models.map((model) => ({
    slug: model.slug,
    displayName: model.displayName,
    contextWindow: model.contextWindow,
    reasoningLevels: model.reasoningLevels,
  }));
}
