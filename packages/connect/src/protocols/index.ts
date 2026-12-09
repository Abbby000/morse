import { MorseError } from "@morse/protocol";
import type { ProviderProtocol } from "../domain";
import { anthropicAdapter } from "./anthropic";
import { geminiAdapter } from "./gemini";
import { openAiAdapter } from "./openai";
import type { ProviderAdapter } from "./types";

const ADAPTERS: Readonly<Record<ProviderProtocol, ProviderAdapter>> = {
  "openai-chat": openAiAdapter,
  "anthropic-messages": anthropicAdapter,
  "gemini-generate-content": geminiAdapter,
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
