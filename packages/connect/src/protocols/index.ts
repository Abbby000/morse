import { MorseError } from "@morse/core";
import type { ProviderProtocol } from "../domain";
import { anthropicAdapter } from "./anthropic";
import { geminiAdapter } from "./gemini";
import { openAiAdapter } from "./openai";
import { opencodeHybridAdapter } from "./opencode-hybrid";
import { opencodeServerAdapter } from "./opencode-server";
import type { ProviderAdapter } from "./types";

const ADAPTERS: Readonly<Record<ProviderProtocol, ProviderAdapter>> = {
  "openai-chat": openAiAdapter,
  "anthropic-messages": anthropicAdapter,
  "gemini-generate-content": geminiAdapter,
  "opencode-server": opencodeServerAdapter,
  "opencode-hybrid": opencodeHybridAdapter,
};

export function adapterFor(protocol: ProviderProtocol): ProviderAdapter {
  const adapter = ADAPTERS[protocol];
  if (adapter === undefined) {
    throw new MorseError("provider", `no adapter for protocol ${protocol}`);
  }
  return adapter;
}

export type {
  ProviderAdapter,
  ProviderDefinition,
  RoutedTurnRequest,
} from "./types";
