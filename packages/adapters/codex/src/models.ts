import { MorseError } from "@morse/core";
import type { CredentialSource, ModelInfo, ModelSummary } from "@morse/core";
import { createTokenSource } from "./auth";
import { CLIENT_VERSION, CODEX_BASE_URL, defaultAuthFile } from "./config";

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
  credentials: CredentialSource,
  baseUrl: string = CODEX_BASE_URL,
): Promise<readonly ModelInfo[]> {
  const { bearer, account } = await credentials.access();
  const url = `${baseUrl}/models?client_version=${encodeURIComponent(CLIENT_VERSION)}`;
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

export async function listModels(
  authFile?: string,
  baseUrl?: string,
): Promise<readonly ModelSummary[]> {
  const credentials = createTokenSource(authFile ?? defaultAuthFile());
  const models = await fetchModels(credentials, baseUrl);
  return models.map((model) => ({
    slug: model.slug,
    displayName: model.displayName,
    contextWindow: model.contextWindow,
    reasoningLevels: model.reasoningLevels,
  }));
}
