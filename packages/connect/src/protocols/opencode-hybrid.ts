import { MorseError } from "@morse/core/errors";
import { openAiAdapter } from "./openai";
import { opencodeServerAdapter } from "./opencode-server";
import type {
  ProviderAdapter,
  ProviderDefinition,
  RoutedTurnRequest,
} from "./types";

function shouldFallback(cause: unknown): boolean {
  if (!(cause instanceof MorseError)) return false;
  if (cause.kind === "cancelled") return false;
  if (cause.kind === "auth" || cause.kind === "network") return true;
  return /free usage limit|quota|429/i.test(cause.message);
}

async function fetchModels(
  provider: ProviderDefinition,
  secret: string,
  signal?: AbortSignal,
) {
  try {
    return await openAiAdapter.fetchModels(provider, secret, signal);
  } catch (cause) {
    if (!shouldFallback(cause)) throw cause;
    return opencodeServerAdapter.fetchModels(provider, secret, signal);
  }
}

async function streamTurn(input: RoutedTurnRequest) {
  try {
    return await openAiAdapter.streamTurn(input);
  } catch (cause) {
    if (!shouldFallback(cause)) throw cause;
    return opencodeServerAdapter.streamTurn(input);
  }
}

export const opencodeHybridAdapter: ProviderAdapter = {
  protocol: "opencode-hybrid",
  fetchModels,
  streamTurn,
};
